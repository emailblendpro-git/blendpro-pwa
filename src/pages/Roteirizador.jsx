import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import api from '../services/api';
import { useUsuario } from '../hooks/useUsuario';
import { dividirEmDias, ordenarParadas, distanciaRota, linksGoogleMaps } from '../utils/roteirizador';

const TOLERANCIAS = { regiao: 0.6, flexivel: 0.35, igual: 0 };
const CORES = ['#38bdf8', '#f59e0b', '#22c55e', '#e879f9'];

const montarEndereco = (m) => {
    const cidadeUf = [m.cidade, m.uf].filter(Boolean).join('/');
    return [m.endereco, m.bairro, cidadeUf].filter(Boolean).join(', ');
};

// Aceita "-30.05, -51.17" ou um link do Google Maps com @lat,lng / ?q=lat,lng
function lerCoordenadas(texto) {
    const t = String(texto || '').trim();
    const m = t.match(/(-?\d{1,3}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/);
    if (!m) return null;
    const lat = parseFloat(m[1]);
    const lng = parseFloat(m[2]);
    return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

export default function Roteirizador() {
    const navigate = useNavigate();
    const { podeGerenciar } = useUsuario();

    const [maquinas, setMaquinas] = useState([]);
    const [partida, setPartida] = useState(null);
    const [enderecoPartida, setEnderecoPartida] = useState('');
    const [carregando, setCarregando] = useState(true);
    const [erro, setErro] = useState('');
    const [msgPartida, setMsgPartida] = useState('');

    const [incluidas, setIncluidas] = useState(new Set());
    const [numDias, setNumDias] = useState(2);
    const [dias, setDias] = useState(null);
    const [equilibrio, setEquilibrio] = useState('regiao');

    const [geoProgresso, setGeoProgresso] = useState(null);
    const [manual, setManual] = useState({});

    const mapaRef = useRef(null);
    const mapaDivRef = useRef(null);
    const camadaRef = useRef(null);

    const carregar = useCallback(async () => {
        try {
            const { data } = await api.get('/roteirizador/dados');
            setMaquinas(data.maquinas);
            setPartida(data.partida);
            setEnderecoPartida((atual) => atual || data.partida?.endereco || '');
            return data.maquinas;
        } catch (e) {
            setErro(e.response?.data?.erro || 'Erro ao carregar dados.');
            return [];
        } finally {
            setCarregando(false);
        }
    }, []);

    useEffect(() => {
        carregar().then((lista) => {
            // por padrão entram as máquinas que não estão em estoque
            setIncluidas(new Set(lista.filter((m) => m.status !== 'Em Estoque').map((m) => m.numero_serie)));
        });
    }, [carregar]);

    const comCoord = useMemo(() => maquinas.filter((m) => m.latitude != null && m.longitude != null), [maquinas]);
    const semCoord = useMemo(
        () => maquinas.filter((m) => (m.latitude == null || m.longitude == null) && incluidas.has(m.numero_serie)),
        [maquinas, incluidas]
    );

    const base = useMemo(
        () => (partida ? { lat: Number(partida.latitude), lng: Number(partida.longitude) } : null),
        [partida]
    );

    // ── Ponto de partida ──
    const salvarPartida = async () => {
        setMsgPartida('Localizando...');
        try {
            const coords = lerCoordenadas(enderecoPartida);
            const payload = coords
                ? { endereco: enderecoPartida, latitude: coords.lat, longitude: coords.lng }
                : { endereco: enderecoPartida };
            const { data } = await api.put('/roteirizador/partida', payload);
            setPartida(data);
            setMsgPartida('Ponto de partida salvo.');
            setDias(null);
        } catch (e) {
            setMsgPartida(e.response?.data?.erro || 'Erro ao salvar ponto de partida.');
        }
    };

    // ── Geocodificação em blocos ──
    const geocodificarPendentes = async () => {
        const pendentes = maquinas
            .filter((m) => m.latitude == null && incluidas.has(m.numero_serie) && montarEndereco(m))
            .map((m) => m.numero_serie);
        if (pendentes.length === 0) return;
        const falhas = [];
        for (let i = 0; i < pendentes.length; i += 5) {
            setGeoProgresso(`Localizando endereços... ${Math.min(i, pendentes.length)}/${pendentes.length}`);
            try {
                const { data } = await api.post('/roteirizador/geocodificar', { seriais: pendentes.slice(i, i + 5) });
                data.resultados.filter((r) => !r.ok).forEach((r) => falhas.push(r.numero_serie));
            } catch {
                pendentes.slice(i, i + 5).forEach((s) => falhas.push(s));
            }
        }
        await carregar();
        setGeoProgresso(falhas.length ? `Concluído. Não localizadas: ${falhas.join(', ')} — informe as coordenadas abaixo.` : 'Concluído. Todos os endereços foram localizados.');
    };

    const salvarManual = async (serial) => {
        const c = lerCoordenadas(manual[serial]);
        if (!c) { alert('Use o formato: -30.0346, -51.2177 (ou cole um link do Google Maps com as coordenadas).'); return; }
        try {
            await api.put(`/roteirizador/maquinas/${encodeURIComponent(serial)}/coordenadas`, { latitude: c.lat, longitude: c.lng });
            await carregar();
        } catch (e) {
            alert(e.response?.data?.erro || 'Erro ao salvar coordenadas.');
        }
    };

    // ── Geração das rotas ──
    const paradasSelecionadas = useMemo(
        () => comCoord
            .filter((m) => incluidas.has(m.numero_serie))
            .map((m) => ({
                serial: m.numero_serie,
                nome: m.nome_cliente || m.numero_serie,
                endereco: montarEndereco(m),
                lat: Number(m.latitude),
                lng: Number(m.longitude),
            })),
        [comCoord, incluidas]
    );

    const gerarRotas = () => {
        if (paradasSelecionadas.length === 0) return;
        const grupos = dividirEmDias(paradasSelecionadas, numDias, base, TOLERANCIAS[equilibrio]);
        setDias(grupos.map((g) => ordenarParadas(g, base)));
    };

    const moverParada = (diaOrigem, serial, diaDestino) => {
        if (diaOrigem === diaDestino) return;
        setDias((atual) => {
            const parada = atual[diaOrigem].find((p) => p.serial === serial);
            return atual.map((g, i) => {
                if (i === diaOrigem) return ordenarParadas(g.filter((p) => p.serial !== serial), base);
                if (i === diaDestino) return ordenarParadas([...g, parada], base);
                return g;
            });
        });
    };

    const alternarIncluida = (serial) => {
        setIncluidas((s) => {
            const n = new Set(s);
            if (n.has(serial)) n.delete(serial); else n.add(serial);
            return n;
        });
        setDias(null);
    };

    // ── Mapa ──
    useEffect(() => {
        if (carregando || !mapaDivRef.current || mapaRef.current) return;
        const mapa = L.map(mapaDivRef.current).setView([-30.03, -51.2], 10);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap',
        }).addTo(mapa);
        camadaRef.current = L.layerGroup().addTo(mapa);
        mapaRef.current = mapa;
        return () => { mapa.remove(); mapaRef.current = null; };
    }, [carregando]);

    useEffect(() => {
        const mapa = mapaRef.current;
        const camada = camadaRef.current;
        if (!mapa || !camada) return;
        camada.clearLayers();
        const bounds = [];

        const pino = (cor, texto, titulo) => L.marker([0, 0], {
            title: titulo,
            icon: L.divIcon({
                className: '',
                html: `<div style="background:${cor};color:#0f172a;border:2px solid #0f172a;border-radius:50%;width:26px;height:26px;display:flex;align-items:center;justify-content:center;font:bold 12px Arial;box-shadow:0 1px 4px rgba(0,0,0,.6)">${texto}</div>`,
                iconSize: [26, 26],
                iconAnchor: [13, 13],
            }),
        });

        if (base) {
            pino('#f8fafc', '🏠', 'Partida').setLatLng([base.lat, base.lng]).addTo(camada);
            bounds.push([base.lat, base.lng]);
        }

        if (dias) {
            dias.forEach((g, d) => {
                const cor = CORES[d % CORES.length];
                const linha = [...(base ? [base] : []), ...g, ...(base ? [base] : [])].map((p) => [p.lat, p.lng]);
                L.polyline(linha, { color: cor, weight: 3, opacity: 0.8 }).addTo(camada);
                g.forEach((p, i) => {
                    pino(cor, i + 1, `${p.nome}`).setLatLng([p.lat, p.lng])
                        .bindPopup(`<b>Dia ${d + 1} · parada ${i + 1}</b><br>${p.nome}<br>${p.serial}<br>${p.endereco}`)
                        .addTo(camada);
                    bounds.push([p.lat, p.lng]);
                });
            });
        } else {
            paradasSelecionadas.forEach((p) => {
                L.circleMarker([p.lat, p.lng], { radius: 6, color: '#0f172a', weight: 2, fillColor: '#94a3b8', fillOpacity: 1 })
                    .bindPopup(`${p.nome}<br>${p.serial}`).addTo(camada);
                bounds.push([p.lat, p.lng]);
            });
        }
        if (bounds.length) mapa.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
    }, [dias, paradasSelecionadas, base, carregando]);

    if (carregando) return <div style={{ ...styles.container, padding: 40 }}>Carregando...</div>;

    const kmTotal = dias ? dias.reduce((s, g) => s + distanciaRota(g, base), 0) : 0;

    return (
        <div style={styles.container}>
            <div style={styles.header}>
                <h1 style={styles.titulo}>BlendPro</h1>
                <button style={styles.botaoVoltar} onClick={() => navigate('/maquinas')}>← Voltar</button>
            </div>

            <div style={styles.conteudo}>
                <h2 style={styles.pageTitulo}>Roteirizador de Abastecimento</h2>
                {erro && <p style={{ color: '#f87171' }}>{erro}</p>}

                {/* Partida */}
                <div style={styles.painel}>
                    <h3 style={styles.secaoTitulo}>1. Ponto de partida</h3>
                    {podeGerenciar ? (
                        <>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                                <input
                                    style={{ ...styles.input, flex: 1, minWidth: 260 }}
                                    placeholder="Endereço de saída (ex.: Rua X, 123, Bairro, Porto Alegre/RS) ou coordenadas"
                                    value={enderecoPartida}
                                    onChange={(e) => setEnderecoPartida(e.target.value)}
                                />
                                <button style={styles.botaoPrimario} onClick={salvarPartida} disabled={!enderecoPartida.trim()}>
                                    Localizar e salvar
                                </button>
                            </div>
                            {msgPartida && <p style={styles.dica}>{msgPartida}</p>}
                        </>
                    ) : null}
                    <p style={styles.dica}>
                        {partida
                            ? `Partida atual: ${partida.endereco || `${partida.latitude}, ${partida.longitude}`}. A rota sai e volta para este ponto.`
                            : 'Sem ponto de partida: as rotas serão calculadas só entre as máquinas (sem o trecho de ida e volta).'}
                    </p>
                </div>

                {/* Máquinas */}
                <div style={styles.painel}>
                    <h3 style={styles.secaoTitulo}>2. Máquinas da semana</h3>
                    <p style={styles.dica}>
                        {incluidas.size} selecionadas · {paradasSelecionadas.length} com localização no mapa · {semCoord.length} sem localização.
                        Máquinas em estoque ficam desmarcadas por padrão.
                    </p>
                    <div style={styles.listaMaquinas}>
                        {maquinas.map((m) => (
                            <label key={m.numero_serie} style={styles.itemMaquina}>
                                <input type="checkbox" checked={incluidas.has(m.numero_serie)} onChange={() => alternarIncluida(m.numero_serie)} />
                                <span style={{ color: m.latitude != null ? '#22c55e' : '#ef4444' }}>●</span>
                                <span style={{ fontWeight: 'bold' }}>{m.numero_serie}</span>
                                <span style={{ color: '#cbd5e1' }}>{m.nome_cliente || '—'}</span>
                                <span style={{ color: '#64748b', fontSize: 12 }}>{m.status}</span>
                            </label>
                        ))}
                    </div>

                    {podeGerenciar && semCoord.length > 0 && (
                        <div style={{ marginTop: 14 }}>
                            <button style={styles.botaoPrimario} onClick={geocodificarPendentes} disabled={!!geoProgresso && geoProgresso.startsWith('Localizando')}>
                                📍 Localizar endereços pendentes ({semCoord.length})
                            </button>
                            {geoProgresso && <p style={styles.dica}>{geoProgresso}</p>}
                            <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 6 }}>
                                {semCoord.map((m) => (
                                    <div key={m.numero_serie} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
                                        <span style={{ width: 120 }}>{m.numero_serie}</span>
                                        <span style={{ flex: 1, minWidth: 180, color: '#94a3b8' }}>{montarEndereco(m) || 'Sem endereço cadastrado'}</span>
                                        <input
                                            style={{ ...styles.input, width: 220 }}
                                            placeholder="-30.0346, -51.2177"
                                            value={manual[m.numero_serie] || ''}
                                            onChange={(e) => setManual({ ...manual, [m.numero_serie]: e.target.value })}
                                        />
                                        <button style={styles.botaoSecundario} onClick={() => salvarManual(m.numero_serie)}>Salvar</button>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                {/* Geração */}
                <div style={styles.painel}>
                    <h3 style={styles.secaoTitulo}>3. Gerar rotas</h3>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ color: '#94a3b8' }}>Dividir em</span>
                        {[1, 2, 3].map((n) => (
                            <button key={n} style={n === numDias ? styles.botaoPrimario : styles.botaoSecundario}
                                onClick={() => { setNumDias(n); setDias(null); }}>
                                {n} dia{n > 1 ? 's' : ''}
                            </button>
                        ))}
                        <select
                            aria-label="Equilíbrio entre os dias"
                            style={styles.input}
                            value={equilibrio}
                            onChange={(e) => { setEquilibrio(e.target.value); setDias(null); }}>
                            <option value="regiao">Por região (dias mais separados)</option>
                            <option value="flexivel">Equilíbrio flexível (±35%)</option>
                            <option value="igual">Mesma quantidade de paradas</option>
                        </select>
                        <button style={styles.botaoVerde} onClick={gerarRotas} disabled={paradasSelecionadas.length === 0}>
                            🧭 Gerar rotas
                        </button>
                    </div>
                    {dias && (
                        <p style={styles.dica}>
                            Total estimado: {kmTotal.toFixed(0)} km (linha reta × 1,35; o Google Maps mostra o valor real ao abrir a rota).
                        </p>
                    )}
                </div>

                <div ref={mapaDivRef} style={styles.mapa} />

                {dias && (
                    <div style={styles.diasGrid}>
                        {dias.map((g, d) => {
                            const cor = CORES[d % CORES.length];
                            const links = g.length ? linksGoogleMaps(g, base) : [];
                            return (
                                <div key={d} style={{ ...styles.diaCard, borderTop: `4px solid ${cor}` }}>
                                    <h3 style={{ margin: 0, color: cor }}>Dia {d + 1}</h3>
                                    <p style={styles.dica}>{g.length} parada{g.length !== 1 ? 's' : ''} · ~{distanciaRota(g, base).toFixed(0)} km</p>
                                    <ol style={{ paddingLeft: 20, margin: '8px 0', display: 'flex', flexDirection: 'column', gap: 8 }}>
                                        {g.map((p) => (
                                            <li key={p.serial} style={{ fontSize: 13 }}>
                                                <div><b>{p.serial}</b> — {p.nome}</div>
                                                <div style={{ color: '#64748b', fontSize: 12 }}>{p.endereco}</div>
                                                <select
                                                    aria-label={`Mover ${p.serial} para outro dia`}
                                                    style={{ ...styles.input, width: 'auto', padding: '3px 6px', fontSize: 12, marginTop: 4 }}
                                                    value={d}
                                                    onChange={(e) => moverParada(d, p.serial, Number(e.target.value))}>
                                                    {dias.map((_, i) => <option key={i} value={i}>Dia {i + 1}</option>)}
                                                </select>
                                            </li>
                                        ))}
                                    </ol>
                                    {links.map((href, i) => (
                                        <a key={i} href={href} target="_blank" rel="noopener noreferrer" style={styles.linkMaps}>
                                            🗺️ Abrir no Google Maps{links.length > 1 ? ` (trecho ${i + 1}/${links.length})` : ''}
                                        </a>
                                    ))}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
        </div>
    );
}

const styles = {
    container: { minHeight: '100vh', backgroundColor: '#0f172a', color: '#f1f5f9', fontFamily: 'Arial, sans-serif' },
    header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 32px', backgroundColor: '#1e293b', borderBottom: '1px solid #334155' },
    titulo: { color: '#38bdf8', margin: 0, fontSize: '28px' },
    botaoVoltar: { padding: '8px 16px', backgroundColor: '#334155', color: '#f1f5f9', border: '1px solid #475569', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' },
    conteudo: { padding: '32px', maxWidth: '1200px', margin: '0 auto' },
    pageTitulo: { color: '#f1f5f9', marginTop: 0 },
    painel: { backgroundColor: '#1e293b', borderRadius: '12px', padding: '20px', marginBottom: '20px' },
    secaoTitulo: { color: '#38bdf8', margin: '0 0 10px 0', fontSize: '16px' },
    dica: { color: '#94a3b8', fontSize: '13px', margin: '8px 0 0 0' },
    input: { padding: '10px 14px', backgroundColor: '#0f172a', color: '#f1f5f9', border: '1px solid #334155', borderRadius: '8px', fontSize: '14px', boxSizing: 'border-box' },
    botaoPrimario: { padding: '10px 16px', backgroundColor: '#0ea5e9', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' },
    botaoSecundario: { padding: '10px 16px', backgroundColor: '#334155', color: '#f1f5f9', border: '1px solid #475569', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' },
    botaoVerde: { padding: '10px 18px', backgroundColor: '#22c55e', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' },
    listaMaquinas: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '6px', maxHeight: 260, overflowY: 'auto' },
    itemMaquina: { display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, backgroundColor: '#0f172a', padding: '6px 10px', borderRadius: 6, cursor: 'pointer' },
    mapa: { height: 460, borderRadius: 12, overflow: 'hidden', marginBottom: 20, border: '1px solid #334155' },
    diasGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 16 },
    diaCard: { backgroundColor: '#1e293b', borderRadius: 12, padding: 16 },
    linkMaps: { display: 'block', textAlign: 'center', padding: '10px', backgroundColor: '#1a73e8', color: '#fff', borderRadius: 8, textDecoration: 'none', fontWeight: 'bold', fontSize: 14, marginTop: 8 },
};
