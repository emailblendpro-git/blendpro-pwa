import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { useUsuario } from '../hooks/useUsuario';
import { QRCodeSVG } from 'qrcode.react';
import { hojeLocal } from '../utils/data';
import { useScrollAoSelecionar } from '../hooks/useScrollAoSelecionar';

const podeImprimirComprovante = (m) =>
    (m.status === 'Ativa' || m.status === 'Em Teste') && !!m.nome_cliente;

// Monta o endereço de instalação da máquina (vindo do cadastro do cliente)
const montarEnderecoMaquina = (m) => {
    if (!m) return '';
    const cidadeUf = m.cidade && m.uf ? `${m.cidade} - ${m.uf}` : (m.cidade || m.uf || '');
    return [m.endereco, m.bairro, cidadeUf].filter(Boolean).join(', ');
};

const linkGoogleMaps = (endereco) =>
    `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(endereco)}`;

const linkWaze = (endereco) =>
    `https://waze.com/ul?q=${encodeURIComponent(endereco)}&navigate=yes`;

const MESES_FOLHA = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
];

const corStatus = (status) => {
    if (status === 'Em Estoque') return '#ef4444';
    if (status === 'Em Teste') return '#f59e0b';
    if (status === 'Ativa') return '#22c55e';
    return '#94a3b8';
};

export default function Maquinas() {
    const navigate = useNavigate();
    const { podeGerenciar, podeManutencao } = useUsuario();
    const [maquinas, setMaquinas] = useState([]);
    const [carregando, setCarregando] = useState(true);
    const [mostrarForm, setMostrarForm] = useState(false);
    const [salvando, setSalvando] = useState(false);
    const [maquinaSelecionada, setMaquinaSelecionada] = useState(null);

    const painelRef = useScrollAoSelecionar(maquinaSelecionada?.numero_serie);
    useEffect(() => { setMovimento(null); }, [maquinaSelecionada?.numero_serie]);
    const movimentoAberto = !!movimento;
    useEffect(() => {
        if (movimentoAberto) movimentoRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, [movimentoAberto]);
    const [clientes, setClientes] = useState([]);
    const [produtos, setProdutos] = useState([]);
    const [usuarios, setUsuarios] = useState([]);
    const [prestadores, setPrestadores] = useState([]);
    const vendedores = prestadores.filter((p) => p.tipo === 'Vendedor');
    const [editando, setEditando] = useState(false);
    const [formEdicao, setFormEdicao] = useState({});
    const [parametrosExistem, setParametrosExistem] = useState(false);
    const [operadorParaAdicionar, setOperadorParaAdicionar] = useState('');
    const [historicoVinculo, setHistoricoVinculo] = useState([]);
    const [selecionadas, setSelecionadas] = useState(new Set());
    const [menuMapa, setMenuMapa] = useState(null);
    const [mostrarFolha, setMostrarFolha] = useState(false);
    const [folhaOperador, setFolhaOperador] = useState('');
    const [folhaMes, setFolhaMes] = useState(String(new Date().getMonth() + 1));
    const [folhaAno, setFolhaAno] = useState(String(new Date().getFullYear()));
    const [dataEfetiva, setDataEfetiva] = useState(hojeLocal());
    const [movimento, setMovimento] = useState(null);
    const movimentoRef = useRef(null);
    const [salvandoMov, setSalvandoMov] = useState(false);
    const [formOperacional, setFormOperacional] = useState({
        vol1: '3000', vol2: '3000', fat1: '19.0', fat2: '66.0', mlx_segundo: '9.5',
    });

    const [formParametros, setFormParametros] = useState({
        icms: '17.00',
        pis: '1.65',
        cofins: '7.60',
        logistico: '4.00',
        comissionado_1: '0.00',
        comissionado_2: '0.00',
        custo_operacional: '10.00',
        outros: '10.00',
        logistico_beneficiario_id: '',
        comissionado_1_beneficiario_id: '',
        comissionado_2_beneficiario_id: '',
        custo_operacional_beneficiario_id: '',
        outros_beneficiario_id: '',
    });
    const [form, setForm] = useState({
        numero_serie: '',
        modelo: '',
        status: '',
        data_aquisicao: '',
        custo_aquisicao: '',
        fornecedor: '',
        versao_firmware: '',
        notas_internas: '',
    });

    const calcularMargem = () => {
        const venda = parseFloat(String(formEdicao.valor_unitario_atual || '0').replace(',', '.')) || 0;
        const idProduto = formEdicao.id_produto || maquinaSelecionada?.id_produto;
        const produto = produtos.find(p => String(p.id) === String(idProduto));
        const custo = parseFloat(produto?.custo_base || 0);
        const totalPct = ['icms', 'pis', 'cofins', 'logistico', 'comissionado_1', 'comissionado_2', 'custo_operacional', 'outros']
            .reduce((acc, campo) => acc + (parseFloat(formParametros[campo] || 0)), 0);
        const deducoes = (venda * totalPct) / 100;
        const margem = venda - deducoes - custo;
        const margemPct = venda > 0 ? (margem / venda) * 100 : 0;
        return { margem, margemPct, venda, custo, deducoes };
    };

    const handleSubmit = async () => {
        if (!form.numero_serie || !form.modelo || !form.status) {
            alert('Preencha os campos obrigatórios: Número de Série, Modelo e Status.');
            return;
        }
        setSalvando(true);
        try {
            await api.post('/maquinas', {
                ...form,
                custo_aquisicao: form.custo_aquisicao
                    ? parseFloat(form.custo_aquisicao.replace(',', '.'))
                    : null,
            });
            alert('Máquina cadastrada com sucesso!');
            setMostrarForm(false);
            setForm({ numero_serie: '', modelo: '', status: '', data_aquisicao: '', custo_aquisicao: '', fornecedor: '', versao_firmware: '', notas_internas: '' });
            const res = await api.get('/maquinas');
            setMaquinas(res.data);
        } catch (erro) {
            alert('Erro ao cadastrar máquina. Tente novamente.');
        } finally {
            setSalvando(false);
        }
    };

    const carregarParametros = async (numero_serie) => {
        try {
            const res = await api.get(`/parametros/${numero_serie}`);
            setFormParametros({
                icms: res.data.icms,
                pis: res.data.pis,
                cofins: res.data.cofins,
                logistico: res.data.logistico,
                comissionado_1: res.data.comissionado_1,
                comissionado_2: res.data.comissionado_2,
                custo_operacional: res.data.custo_operacional,
                outros: res.data.outros,
                logistico_beneficiario_id: res.data.logistico_beneficiario_id || '',
                comissionado_1_beneficiario_id: res.data.comissionado_1_beneficiario_id || '',
                comissionado_2_beneficiario_id: res.data.comissionado_2_beneficiario_id || '',
                custo_operacional_beneficiario_id: res.data.custo_operacional_beneficiario_id || '',
                outros_beneficiario_id: res.data.outros_beneficiario_id || '',
            });
            setParametrosExistem(true);
        } catch {
            setParametrosExistem(false);
        }
    };

    const carregarHistoricoVinculo = async (numero_serie) => {
        try {
            const res = await api.get(`/historico-vinculo-maquina/${numero_serie}`);
            setHistoricoVinculo(res.data.historico || []);
        } catch {
            setHistoricoVinculo([]);
        }
    };

    const adicionarOperador = async () => {
        if (!operadorParaAdicionar) return;
        try {
            await api.post(`/maquinas/${maquinaSelecionada.numero_serie}/operadores`, {
                id_operador: operadorParaAdicionar
            });
            setOperadorParaAdicionar('');
            const res = await api.get(`/maquinas/${maquinaSelecionada.numero_serie}`);
            setMaquinaSelecionada(res.data);
        } catch {
            alert('Erro ao adicionar operador.');
        }
    };

    const removerOperador = async (id_operador) => {
        if (!confirm('Remover este operador?')) return;
        try {
            await api.delete(`/maquinas/${maquinaSelecionada.numero_serie}/operadores/${id_operador}`);
            const res = await api.get(`/maquinas/${maquinaSelecionada.numero_serie}`);
            setMaquinaSelecionada(res.data);
        } catch {
            alert('Erro ao remover operador.');
        }
    };

    const abrirMovimento = (maq) => {
        const instalada = !!maq.id_cliente && maq.status !== 'Em Estoque';
        setMovimento({
            tipo: instalada ? 'transferir' : 'instalar',
            id_cliente: '',
            data: hojeLocal(),
            motivo: '',
            status_destino: '',
            nome_local: '',
            id_vendedor: '',
            id_produto: '',
            valor_unitario_atual: '',
        });
    };

    const confirmarMovimento = async () => {
        const maq = maquinaSelecionada;
        const m = movimento;
        if (m.tipo !== 'retirar' && !m.id_cliente) {
            alert('Selecione o cliente de destino.');
            return;
        }
        const nomeDestino = clientes.find((c) => c.id === m.id_cliente)?.nome_cliente;
        const resumo = m.tipo === 'instalar'
            ? `Instalar ${maq.numero_serie} em ${nomeDestino}?`
            : m.tipo === 'transferir'
                ? `Transferir ${maq.numero_serie} de ${maq.nome_cliente} para ${nomeDestino}?\n\nOperadores autorizados serão removidos.`
                : `Retirar ${maq.numero_serie} de ${maq.nome_cliente} (volta ao estoque)?\n\nOperadores autorizados serão removidos.`;
        if (!confirm(resumo)) return;
        setSalvandoMov(true);
        try {
            const valor = m.valor_unitario_atual
                ? parseFloat(String(m.valor_unitario_atual).replace(',', '.'))
                : null;
            await api.post(`/maquinas/${maq.numero_serie}/movimentar`, {
                tipo: m.tipo,
                id_cliente: m.tipo === 'retirar' ? undefined : m.id_cliente,
                data: m.data,
                motivo: m.motivo || undefined,
                status_destino: m.status_destino || undefined,
                nome_local: m.nome_local || undefined,
                id_vendedor: m.id_vendedor || undefined,
                id_produto: m.id_produto || undefined,
                valor_unitario_atual: valor,
            });
            alert('Movimentação registrada!');
            setMovimento(null);
            const resMaquina = await api.get(`/maquinas/${maq.numero_serie}`);
            setMaquinaSelecionada(resMaquina.data);
            carregarHistoricoVinculo(maq.numero_serie);
            const res = await api.get('/maquinas');
            setMaquinas(res.data);
        } catch (e) {
            alert(e.response?.data?.erro || 'Erro ao movimentar máquina.');
        } finally {
            setSalvandoMov(false);
        }
    };

    const imprimirQRCode = () => {
        const url = `https://blendpro-pwa.vercel.app/abastecer/${maquinaSelecionada.numero_serie}`;
        const svgEl = document.getElementById('qrcode-svg');
        const svgHTML = svgEl ? svgEl.outerHTML : '';
        const win = window.open('', '_blank');
        win.document.write(`
            <html>
            <head><title>QR Code — ${maquinaSelecionada.numero_serie}</title></head>
            <body style="display:flex;justify-content:center;align-items:center;height:100vh;margin:0;background:#fff;font-family:Arial,sans-serif;">
                <div style="text-align:center;padding:32px;border:2px solid #e2e8f0;border-radius:16px;">
                    ${svgHTML}
                    <p style="font-size:16px;font-weight:bold;margin:12px 0 4px 0;color:#0f172a">${maquinaSelecionada.numero_serie}</p>
                    <p style="font-size:13px;color:#64748b;margin:0">${maquinaSelecionada.nome_cliente || ''}</p>
                    <p style="font-size:11px;color:#94a3b8;margin:8px 0 0 0">${url}</p>
                </div>
            </body>
            </html>
        `);
        win.document.close();
        win.print();
    };

    useEffect(() => {
        api.get('/maquinas')
            .then((res) => setMaquinas(res.data))
            .catch(() => setMaquinas([]))
            .finally(() => setCarregando(false));

        api.get('/clientes')
            .then((res) => setClientes(res.data))
            .catch(() => setClientes([]));

        api.get('/produtos')
            .then((res) => setProdutos(res.data))
            .catch(() => setProdutos([]));

        api.get('/usuarios')
            .then((res) => setUsuarios(res.data))
            .catch(() => setUsuarios([]));

        api.get('/prestadores')
            .then((res) => setPrestadores(res.data))
            .catch(() => setPrestadores([]));
    }, []);

    const formatarData = (data) => {
        if (!data) return '—';
        const apenas_data = data.substring(0, 10);
        return new Date(apenas_data + 'T12:00:00').toLocaleDateString('pt-BR');
    };

    const mostrarParametros = (maquina) =>
        maquina?.status === 'Ativa' && maquina?.id_cliente;

    const operadoresExternos = usuarios.filter(u => u.perfil === 'operador_externo');

    const elegiveisComprovante = maquinas.filter(podeImprimirComprovante);
    const todasSelecionadas = elegiveisComprovante.length > 0 && selecionadas.size === elegiveisComprovante.length;

    const alternarSelecionada = (serial) => {
        setSelecionadas((atual) => {
            const proximo = new Set(atual);
            if (proximo.has(serial)) proximo.delete(serial);
            else proximo.add(serial);
            return proximo;
        });
    };

    const alternarTodasSelecionadas = () => {
        setSelecionadas(todasSelecionadas ? new Set() : new Set(elegiveisComprovante.map((m) => m.numero_serie)));
    };

    const imprimirSelecionadas = () => {
        if (selecionadas.size === 0) return;
        window.open(`/maquinas/comprovantes?seriais=${[...selecionadas].join(',')}`, '_blank');
    };

    const abrirNavegacao = (app) => {
        if (!menuMapa) return;
        const endereco = montarEnderecoMaquina(menuMapa);
        if (!endereco) return;
        const url = app === 'waze' ? linkWaze(endereco) : linkGoogleMaps(endereco);
        window.open(url, '_blank', 'noopener');
        setMenuMapa(null);
    };

    const gerarFolhaAbastecimento = () => {
        if (podeGerenciar && !folhaOperador) {
            alert('Selecione o operador.');
            return;
        }
        const params = new URLSearchParams({ mes: folhaMes, ano: folhaAno });
        if (folhaOperador) params.set('operador', folhaOperador);
        window.open(`/maquinas/folha-abastecimento?${params.toString()}`, '_blank');
        setMostrarFolha(false);
    };

    // Select reutilizável de prestador
    const SelectPrestador = ({ campo, label }) => (
            <select
                aria-label={`${label} — Beneficiário`}
                style={{ ...styles.input, flex: 1, minWidth: '180px', width: 'auto' }}
                value={formParametros[campo] || ''}
                onChange={(e) => setFormParametros({ ...formParametros, [campo]: e.target.value })}>
                <option value="">Nenhum beneficiário</option>
                {prestadores.map((p) => (
                    <option key={p.id} value={p.id}>{p.nome} ({p.tipo})</option>
                ))}
            </select>
    );

    return (
        <div style={styles.container}>
            <div style={styles.header}>
                <h1 style={styles.titulo}>BlendPro</h1>
                <button style={styles.botaoVoltar} onClick={() => navigate('/dashboard')}>
                    ← Voltar
                </button>
            </div>
            <div style={styles.conteudo}>
                <div style={styles.topBar}>
                    <h2 style={styles.pageTitulo}>Máquinas</h2>
                    <div style={{ display: 'flex', gap: '10px' }}>
                        {podeManutencao && (
                            <button style={styles.botaoFolha} onClick={() => navigate('/roteirizador')}>
                                🧭 Roteirizador
                            </button>
                        )}
                        {podeManutencao && (
                            <button style={styles.botaoFolha} onClick={() => setMostrarFolha(true)}>
                                🖨️ Folha de Abastecimento
                            </button>
                        )}
                        {podeManutencao && (
                            <button style={styles.botaoFolha} onClick={() => window.open('/maquinas/folha-emergencia', '_blank')}>
                                🚨 Folha de Emergência
                            </button>
                        )}
                        {selecionadas.size > 0 && (
                            <button style={styles.botaoImprimirLote} onClick={imprimirSelecionadas}>
                                🖨️ Imprimir selecionadas ({selecionadas.size})
                            </button>
                        )}
                        {podeGerenciar && (
                            <button style={styles.botaoNovo} onClick={() => setMostrarForm(!mostrarForm)}>
                                {mostrarForm ? '✕ Fechar' : '+ Nova Máquina'}
                            </button>
                        )}
                    </div>
                </div>

                {menuMapa && (
                    <div style={styles.modalOverlay} onClick={() => setMenuMapa(null)}>
                        <div style={{ ...styles.modalCard, maxWidth: '360px' }} onClick={(e) => e.stopPropagation()}>
                            <h3 style={styles.formTitulo}>Como chegar</h3>
                            <p style={{ color: '#94a3b8', fontSize: '13px', margin: '0 0 8px 0' }}>
                                {menuMapa.nome_cliente || menuMapa.numero_serie}
                            </p>
                            <button style={styles.botaoGoogleMaps} onClick={() => abrirNavegacao('google')}>
                                📍 Google Maps
                            </button>
                            <button style={styles.botaoWaze} onClick={() => abrirNavegacao('waze')}>
                                📍 Waze
                            </button>
                            <button style={{ ...styles.botaoFechar, marginTop: '4px' }} onClick={() => setMenuMapa(null)}>
                                Cancelar
                            </button>
                        </div>
                    </div>
                )}

                {mostrarFolha && (
                    <div style={styles.modalOverlay} onClick={() => setMostrarFolha(false)}>
                        <div style={styles.modalCard} onClick={(e) => e.stopPropagation()}>
                            <h3 style={styles.formTitulo}>Folha de Controle de Abastecimento</h3>
                            <p style={{ color: '#94a3b8', fontSize: '13px', margin: '0 0 8px 0' }}>
                                Gera a folha para impressão com as máquinas do operador. O mês e o ano
                                podem ser ajustados na própria folha antes de imprimir.
                            </p>

                            {podeGerenciar && (
                                <div>
                                    <label style={styles.painelLabel}>Operador</label>
                                    <select style={styles.input} value={folhaOperador} onChange={(e) => setFolhaOperador(e.target.value)}>
                                        <option value="">Selecionar operador externo</option>
                                        {operadoresExternos.map((u) => (
                                            <option key={u.id} value={u.id}>{u.nome}</option>
                                        ))}
                                    </select>
                                </div>
                            )}

                            <div style={{ display: 'flex', gap: '10px' }}>
                                <div style={{ flex: 1 }}>
                                    <label style={styles.painelLabel}>Mês</label>
                                    <select style={styles.input} value={folhaMes} onChange={(e) => setFolhaMes(e.target.value)}>
                                        {MESES_FOLHA.map((nome, i) => (
                                            <option key={nome} value={i + 1}>{nome}</option>
                                        ))}
                                    </select>
                                </div>
                                <div style={{ width: '100px' }}>
                                    <label style={styles.painelLabel}>Ano</label>
                                    <input style={styles.input} type="number" value={folhaAno} onChange={(e) => setFolhaAno(e.target.value)} />
                                </div>
                            </div>

                            <div style={{ display: 'flex', gap: '10px', marginTop: '8px' }}>
                                <button style={{ ...styles.botaoFechar, flex: 1 }} onClick={() => setMostrarFolha(false)}>Cancelar</button>
                                <button style={{ ...styles.botaoSalvar, flex: 1, marginTop: 0 }} onClick={gerarFolhaAbastecimento}>Gerar folha</button>
                            </div>
                        </div>
                    </div>
                )}

                {mostrarForm && podeGerenciar && (
                    <div style={styles.form}>
                        <h3 style={styles.formTitulo}>Nova Máquina</h3>
                        <input style={styles.input} placeholder="Número de Série *" value={form.numero_serie} onChange={(e) => setForm({ ...form, numero_serie: e.target.value })} />
                        <select style={styles.input} value={form.modelo} onChange={(e) => setForm({ ...form, modelo: e.target.value })}>
                            <option value="">Modelo *</option>
                            <option value="BP-ONE">BlendPro ONE</option>
                            <option value="BP-CAPS">BlendPro Caps</option>
                        </select>
                        <select style={styles.input} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                            <option value="">Status *</option>
                            <option value="Ativa">Ativa</option>
                            <option value="Em Estoque">Em Estoque</option>
                            <option value="Manutenção">Manutenção</option>
                            <option value="Bloqueada">Bloqueada</option>
                            <option value="Em Montagem">Em Montagem</option>
                            <option value="Em Teste">Em Teste</option>
                        </select>
                        <input style={styles.input} type="date" value={form.data_aquisicao} onChange={(e) => setForm({ ...form, data_aquisicao: e.target.value })} />
                        <input
                            style={styles.input}
                            placeholder="Custo de Aquisição (ex: 1.500,00)"
                            value={form.custo_aquisicao}
                            onChange={(e) => setForm({ ...form, custo_aquisicao: e.target.value })}
                            onBlur={(e) => {
                                const valor = parseFloat(e.target.value.replace(',', '.'));
                                if (!isNaN(valor)) setForm({ ...form, custo_aquisicao: valor.toFixed(2).replace('.', ',') });
                            }}
                        />
                        <input style={styles.input} placeholder="Fornecedor" value={form.fornecedor} onChange={(e) => setForm({ ...form, fornecedor: e.target.value })} />
                        <input style={styles.input} placeholder="Versão do Firmware" value={form.versao_firmware} onChange={(e) => setForm({ ...form, versao_firmware: e.target.value })} />
                        <textarea style={styles.input} placeholder="Notas Internas" value={form.notas_internas} onChange={(e) => setForm({ ...form, notas_internas: e.target.value })} rows={3} />
                        <button style={styles.botaoSalvar} onClick={handleSubmit} disabled={salvando}>
                            {salvando ? 'Salvando...' : 'Salvar Máquina'}
                        </button>
                    </div>
                )}

                {maquinaSelecionada && (
                    <div ref={painelRef} style={styles.painel}>
                        <div style={styles.painelHeader}>
                            <h3 style={styles.painelTitulo}>{maquinaSelecionada.numero_serie}</h3>
                            <div style={{ display: 'flex', gap: '8px' }}>
                                {montarEnderecoMaquina(maquinaSelecionada) && (
                                    <button style={styles.botaoMapaHeader} onClick={() => setMenuMapa(maquinaSelecionada)}>
                                        📍 Como chegar
                                    </button>
                                )}
                                {podeGerenciar && !editando && (
                                    <button style={{ ...styles.botaoEditar, backgroundColor: '#38bdf8' }} onClick={() => movimento ? setMovimento(null) : abrirMovimento(maquinaSelecionada)}>
                                        🔄 Movimentar
                                    </button>
                                )}
                                {podeGerenciar && (
                                    <button style={styles.botaoEditar} onClick={() => {
                                        if (!editando) {
                                            carregarParametros(maquinaSelecionada.numero_serie);
                                            setFormOperacional({
                                                vol1: String(maquinaSelecionada.vol1 ?? '3000'),
                                                vol2: String(maquinaSelecionada.vol2 ?? '3000'),
                                                fat1: String(maquinaSelecionada.fat1 ?? '19.0'),
                                                fat2: String(maquinaSelecionada.fat2 ?? '66.0'),
                                                mlx_segundo: String(maquinaSelecionada.mlx_segundo ?? '9.5'),
                                            });
                                        }
                                        setEditando(!editando);
                                    }}>
                                        {editando ? '✕ Cancelar' : '✏️ Editar'}
                                    </button>
                                )}
                                <button style={styles.botaoFechar} onClick={() => { setMaquinaSelecionada(null); setMovimento(null); }}>
                                    ✕ Fechar
                                </button>
                            </div>
                        </div>

                        {!editando ? (
                            <div>
                                <div style={styles.painelGrid}>
                                    <div style={styles.painelCampo}><span style={styles.painelLabel}>Modelo</span><span>{maquinaSelecionada.modelo || '—'}</span></div>
                                    <div style={styles.painelCampo}><span style={styles.painelLabel}>Status</span><span>{maquinaSelecionada.status || '—'}</span></div>
                                    <div style={styles.painelCampo}><span style={styles.painelLabel}>Cliente</span><span>{maquinaSelecionada.nome_cliente || '—'}</span></div>
                                    <div style={styles.painelCampo}>
                                        <span style={styles.painelLabel}>Vendedor</span>
                                        <span>{maquinaSelecionada.nome_vendedor ? `${maquinaSelecionada.nome_vendedor} — Carteira ${maquinaSelecionada.carteira_vendedor}` : '—'}</span>
                                    </div>
                                    <div style={styles.painelCampo}><span style={styles.painelLabel}>Data de Aquisição</span><span>{formatarData(maquinaSelecionada.data_aquisicao)}</span></div>
                                    <div style={styles.painelCampo}><span style={styles.painelLabel}>Custo de Aquisição</span><span>{maquinaSelecionada.custo_aquisicao ? `R$ ${parseFloat(maquinaSelecionada.custo_aquisicao).toFixed(2).replace('.', ',')}` : '—'}</span></div>
                                    <div style={styles.painelCampo}><span style={styles.painelLabel}>Fornecedor</span><span>{maquinaSelecionada.fornecedor || '—'}</span></div>
                                    <div style={styles.painelCampo}><span style={styles.painelLabel}>Versão Firmware</span><span>{maquinaSelecionada.versao_firmware || '—'}</span></div>
                                    <div style={styles.painelCampo}><span style={styles.painelLabel}>Produto Utilizado</span><span>{maquinaSelecionada.nome_produto || '—'}</span></div>
                                    <div style={styles.painelCampo}>
                                        <span style={styles.painelLabel}>
                                            {maquinaSelecionada.modelo === 'BP-ONE' ? 'Valor por Litro Atual' : 'Valor por Unidade Atual'}
                                        </span>
                                        <span>{maquinaSelecionada.valor_unitario_atual ? `R$ ${parseFloat(maquinaSelecionada.valor_unitario_atual).toFixed(2).replace('.', ',')}` : '—'}</span>
                                    </div>
                                    <div style={styles.painelCampo}><span style={styles.painelLabel}>Notas Internas</span><span>{maquinaSelecionada.notas_internas || '—'}</span></div>
                                </div>

                                {podeGerenciar && movimento && (
                                    <div ref={movimentoRef} style={styles.secaoOperadores}>
                                        <h4 style={styles.secaoTitulo}>🔄 Movimentar máquina</h4>
                                        <div style={styles.form}>
                                            <select style={styles.input} value={movimento.tipo} onChange={(e) => setMovimento({ ...movimento, tipo: e.target.value, status_destino: '' })}>
                                                <option value="instalar">Instalar em cliente (estoque → cliente)</option>
                                                <option value="transferir">Transferir para outro cliente</option>
                                                <option value="retirar">Retirar do cliente (volta ao estoque)</option>
                                            </select>
                                            <p style={{ color: '#94a3b8', fontSize: '13px', margin: 0 }}>
                                                Atual: {maquinaSelecionada.nome_cliente || 'sem cliente'} ({maquinaSelecionada.status})
                                            </p>
                                            {movimento.tipo !== 'retirar' && (
                                                <>
                                                    <select style={styles.input} value={movimento.id_cliente} onChange={(e) => setMovimento({ ...movimento, id_cliente: e.target.value })}>
                                                        <option value="">Cliente de destino *</option>
                                                        {clientes.filter((c) => c.id !== maquinaSelecionada.id_cliente).map((c) => (
                                                            <option key={c.id} value={c.id}>{c.nome_cliente}</option>
                                                        ))}
                                                    </select>
                                                    <input style={styles.input} placeholder="Nome do local (opcional)" value={movimento.nome_local} onChange={(e) => setMovimento({ ...movimento, nome_local: e.target.value })} />
                                                    <select style={styles.input} value={movimento.status_destino} onChange={(e) => setMovimento({ ...movimento, status_destino: e.target.value })}>
                                                        <option value="">Status: Ativa (padrão)</option>
                                                        <option value="Ativa">Ativa</option>
                                                        <option value="Em Teste">Em Teste</option>
                                                    </select>
                                                    <select style={styles.input} value={movimento.id_vendedor} onChange={(e) => setMovimento({ ...movimento, id_vendedor: e.target.value })}>
                                                        <option value="">Vendedor responsável</option>
                                                        {vendedores.map((v) => (
                                                            <option key={v.id} value={v.id}>{v.nome} — Carteira {v.carteira}</option>
                                                        ))}
                                                    </select>
                                                    <select style={styles.input} value={movimento.id_produto} onChange={(e) => setMovimento({ ...movimento, id_produto: e.target.value })}>
                                                        <option value="">Produto</option>
                                                        {produtos.map((p) => (
                                                            <option key={p.id} value={p.id}>{p.nome} ({p.unidade})</option>
                                                        ))}
                                                    </select>
                                                    <input style={styles.input} placeholder="Valor unitário (ex: 8,50)" value={movimento.valor_unitario_atual} onChange={(e) => setMovimento({ ...movimento, valor_unitario_atual: e.target.value })} />
                                                </>
                                            )}
                                            {movimento.tipo === 'retirar' && (
                                                <select style={styles.input} value={movimento.status_destino} onChange={(e) => setMovimento({ ...movimento, status_destino: e.target.value })}>
                                                    <option value="">Destino: Em Estoque (padrão)</option>
                                                    <option value="Em Estoque">Em Estoque</option>
                                                    <option value="Manutenção">Manutenção</option>
                                                    <option value="Bloqueada">Bloqueada</option>
                                                </select>
                                            )}
                                            <div>
                                                <label style={styles.painelLabel}>Data da movimentação</label>
                                                <input style={styles.input} type="date" value={movimento.data} onChange={(e) => setMovimento({ ...movimento, data: e.target.value })} />
                                            </div>
                                            <input style={styles.input} placeholder="Motivo / observação" value={movimento.motivo} onChange={(e) => setMovimento({ ...movimento, motivo: e.target.value })} />
                                            <p style={{ color: '#f59e0b', fontSize: '12px', margin: 0 }}>
                                                Vendedor, produto, valor, nome do local e operadores autorizados do cliente anterior são limpos (ou substituídos pelos informados).
                                            </p>
                                            <button style={styles.botaoSalvar} disabled={salvandoMov} onClick={confirmarMovimento}>
                                                {salvandoMov ? 'Salvando...' : 'Confirmar movimentação'}
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {podeGerenciar && (
                                    <div style={styles.secaoOperadores}>
                                        <h4 style={styles.secaoTitulo}>👷 Operadores Autorizados</h4>
                                        <div style={styles.operadoresList}>
                                            {(maquinaSelecionada.operadores_autorizados || []).length === 0 ? (
                                                <p style={{ color: '#94a3b8', fontSize: '14px' }}>Nenhum operador autorizado.</p>
                                            ) : (
                                                (maquinaSelecionada.operadores_autorizados || []).map((op) => (
                                                    <div key={op.id} style={styles.operadorItem}>
                                                        <span>{op.nome} — {op.email}</span>
                                                        <button style={styles.botaoRemover} onClick={() => removerOperador(op.id)}>✕</button>
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                        <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                                            <select style={{ ...styles.input, flex: 1 }} value={operadorParaAdicionar} onChange={(e) => setOperadorParaAdicionar(e.target.value)}>
                                                <option value="">Selecionar Operador Externo</option>
                                                {operadoresExternos
                                                    .filter(u => !(maquinaSelecionada.operadores_autorizados || []).some(op => op.id === u.id))
                                                    .map((u) => (
                                                        <option key={u.id} value={u.id}>{u.nome}</option>
                                                    ))}
                                            </select>
                                            <button style={styles.botaoAdicionar} onClick={adicionarOperador}>+ Adicionar</button>
                                        </div>
                                    </div>
                                )}

                                {podeGerenciar && (
                                    <div style={styles.secaoOperadores}>
                                        <h4 style={styles.secaoTitulo}>📜 Histórico de Vínculo</h4>
                                        {historicoVinculo.length === 0 ? (
                                            <p style={{ color: '#94a3b8', fontSize: '14px' }}>Nenhum histórico registrado.</p>
                                        ) : (
                                            <div style={styles.operadoresList}>
                                                {historicoVinculo.map((h) => (
                                                    <div key={h.id} style={styles.operadorItem}>
                                                        <span>
                                                            📅 {formatarData(h.data_vigencia)} — {h.tipo === 'retirar' ? `Retirada de ${h.nome_cliente_anterior || '—'}` : h.tipo === 'transferir' ? `Transferida de ${h.nome_cliente_anterior || '—'} para ${h.nome_cliente || '—'}` : h.tipo === 'instalar' ? `Instalada em ${h.nome_cliente || '—'}` : (h.nome_cliente || 'Sem cliente')} ({h.status})
                                                            {h.observacao ? ` · ${h.observacao}` : ''}
                                                            {h.criado_por ? ` · ${h.criado_por}` : ''}
                                                        </span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {podeGerenciar && (
                                    <div style={styles.secaoOperadores}>
                                        <h4 style={styles.secaoTitulo}>📱 QR Code de Abastecimento</h4>
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
                                            <div id="qrcode-svg">
                                                <QRCodeSVG
                                                    value={`https://blendpro-pwa.vercel.app/abastecer/${maquinaSelecionada.numero_serie}`}
                                                    size={180}
                                                    bgColor="#ffffff"
                                                    fgColor="#0f172a"
                                                />
                                            </div>
                                            <p style={{ color: '#94a3b8', fontSize: '12px', margin: 0 }}>
                                                {maquinaSelecionada.numero_serie}
                                            </p>
                                            <button style={styles.botaoAdicionar} onClick={imprimirQRCode}>
                                                🖨️ Imprimir QR Code
                                            </button>
                                        </div>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div style={styles.form}>
                                <select style={styles.input} value={formEdicao.modelo || ''} onChange={(e) => setFormEdicao({ ...formEdicao, modelo: e.target.value })}>
                                    <option value="">Modelo *</option>
                                    <option value="BP-ONE">BlendPro ONE</option>
                                    <option value="BP-CAPS">BlendPro Caps</option>
                                </select>
                                <select style={styles.input} value={formEdicao.status || ''} onChange={(e) => setFormEdicao({ ...formEdicao, status: e.target.value })}>
                                    <option value="">Status *</option>
                                    <option value="Ativa">Ativa</option>
                                    <option value="Em Estoque">Em Estoque</option>
                                    <option value="Manutenção">Manutenção</option>
                                    <option value="Bloqueada">Bloqueada</option>
                                    <option value="Em Montagem">Em Montagem</option>
                                    <option value="Em Teste">Em Teste</option>
                                </select>
                                <input style={styles.input} type="date" value={formEdicao.data_aquisicao ? formEdicao.data_aquisicao.substring(0, 10) : ''} onChange={(e) => setFormEdicao({ ...formEdicao, data_aquisicao: e.target.value })} />
                                <input style={styles.input} placeholder="Custo de Aquisição" value={formEdicao.custo_aquisicao || ''} onChange={(e) => setFormEdicao({ ...formEdicao, custo_aquisicao: e.target.value })} />
                                <select style={styles.input} value={formEdicao.id_cliente || ''} onChange={(e) => setFormEdicao({ ...formEdicao, id_cliente: e.target.value })}>
                                    <option value="">Vincular a um Cliente</option>
                                    {clientes.map((c) => (
                                        <option key={c.id} value={c.id}>{c.nome_cliente}</option>
                                    ))}
                                </select>
                                <div>
                                    <label style={styles.painelLabel}>Data efetiva (cliente/status a partir de)</label>
                                    <input style={styles.input} type="date" value={dataEfetiva} onChange={(e) => setDataEfetiva(e.target.value)} />
                                </div>
                                <select style={styles.input} value={formEdicao.id_vendedor || ''} onChange={(e) => setFormEdicao({ ...formEdicao, id_vendedor: e.target.value })}>
                                    <option value="">Vincular Vendedor Responsável</option>
                                    {vendedores.map((v) => (
                                        <option key={v.id} value={v.id}>{v.nome} — Carteira {v.carteira}</option>
                                    ))}
                                </select>
                                <select style={styles.input} value={formEdicao.id_produto || ''} onChange={(e) => setFormEdicao({ ...formEdicao, id_produto: e.target.value })}>
                                    <option value="">Vincular um Produto</option>
                                    {produtos.map((p) => (
                                        <option key={p.id} value={p.id}>{p.nome} ({p.unidade})</option>
                                    ))}
                                </select>
                                <input
                                    style={styles.input}
                                    placeholder="Valor Unitário Atual (ex: 8,50)"
                                    value={formEdicao.valor_unitario_atual || ''}
                                    onChange={(e) => setFormEdicao({ ...formEdicao, valor_unitario_atual: e.target.value })}
                                    onBlur={(e) => {
                                        const valor = parseFloat(e.target.value.replace(',', '.'));
                                        if (!isNaN(valor)) setFormEdicao({ ...formEdicao, valor_unitario_atual: valor.toFixed(2).replace('.', ',') });
                                    }}
                                />
                                <input style={styles.input} placeholder="Fornecedor" value={formEdicao.fornecedor || ''} onChange={(e) => setFormEdicao({ ...formEdicao, fornecedor: e.target.value })} />
                                <input style={styles.input} placeholder="Versão do Firmware" value={formEdicao.versao_firmware || ''} onChange={(e) => setFormEdicao({ ...formEdicao, versao_firmware: e.target.value })} />
                                <textarea style={styles.input} placeholder="Notas Internas" value={formEdicao.notas_internas || ''} onChange={(e) => setFormEdicao({ ...formEdicao, notas_internas: e.target.value })} rows={3} />

                                {/* ── Parâmetros Operacionais ── */}
                                <div style={styles.secaoParametros}>
                                    <h4 style={styles.secaoTitulo}>⚙️ Parâmetros Operacionais</h4>
                                    <p style={styles.secaoDesc}>Enviados para a máquina via CONFIG_PARAM</p>
                                    {[
                                        { campo: 'vol1', label: 'Volume P1 (mL)' },
                                        { campo: 'fat1', label: 'Diluição P1 (1:X)' },
                                        { campo: 'vol2', label: 'Volume P2 (mL)' },
                                        { campo: 'fat2', label: 'Diluição P2 (1:X)' },
                                        { campo: 'mlx_segundo', label: 'Calibração da Bomba (mL/s)' },
                                    ].map(({ campo, label }) => (
                                        <div key={campo} style={styles.campoParametro}>
                                            <label style={styles.labelParametro}>{label}</label>
                                            <span style={styles.igualParametro}>=</span>
                                            <input style={{ ...styles.input, ...styles.inputPct }} type="number" step="0.1"
                                                value={formOperacional[campo]}
                                                onChange={(e) => setFormOperacional({ ...formOperacional, [campo]: e.target.value })}
                                            />
                                        </div>
                                    ))}
                                </div>

                                {mostrarParametros(formEdicao) && (
                                    <div style={styles.secaoParametros}>
                                        <h4 style={styles.secaoTitulo}>💰 Parâmetros Financeiros</h4>
                                        <p style={styles.secaoDesc}>Valores em % sobre o preço de venda</p>

                                        {/* Tributos — sem beneficiário */}
                                        <p style={{ color: '#94a3b8', fontSize: '12px', margin: '4px 0', fontWeight: 'bold' }}>📋 Tributos</p>
                                        {[
                                            { campo: 'icms', label: 'ICMS' },
                                            { campo: 'pis', label: 'PIS' },
                                            { campo: 'cofins', label: 'COFINS' },
                                        ].map(({ campo, label }) => (
                                            <div key={campo} style={styles.campoParametro}>
                                                <label style={styles.labelParametro}>{label} (%)</label>
                                                <span style={styles.igualParametro}>=</span>
                                                <input
                                                    style={{ ...styles.input, ...styles.inputPct }}
                                                    type="number"
                                                    step="0.01"
                                                    value={formParametros[campo]}
                                                    onChange={(e) => setFormParametros({ ...formParametros, [campo]: e.target.value })}
                                                />
                                            </div>
                                        ))}

                                        {/* Com beneficiário */}
                                        <p style={{ color: '#94a3b8', fontSize: '12px', margin: '12px 0 4px 0', fontWeight: 'bold' }}>👤 Com Beneficiário</p>

                                        <div key="logistico" style={styles.campoParametro}>
                                            <label style={styles.labelParametro}>Logístico (%)</label>
<span style={styles.igualParametro}>=</span>
<input style={{ ...styles.input, ...styles.inputPct }} type="number" step="0.01" value={formParametros.logistico} onChange={(e) => setFormParametros({ ...formParametros, logistico: e.target.value })} />
<SelectPrestador campo="logistico_beneficiario_id" label="Logístico" />
</div>

                                        <div key="comissionado_1" style={styles.campoParametro}>
                                            <label style={styles.labelParametro}>Comissionado 1 (%)</label>
<span style={styles.igualParametro}>=</span>
<input style={{ ...styles.input, ...styles.inputPct }} type="number" step="0.01" value={formParametros.comissionado_1} onChange={(e) => setFormParametros({ ...formParametros, comissionado_1: e.target.value })} />
<SelectPrestador campo="comissionado_1_beneficiario_id" label="Comissionado 1" />
</div>

                                        <div key="comissionado_2" style={styles.campoParametro}>
                                            <label style={styles.labelParametro}>Comissionado 2 (%)</label>
<span style={styles.igualParametro}>=</span>
<input style={{ ...styles.input, ...styles.inputPct }} type="number" step="0.01" value={formParametros.comissionado_2} onChange={(e) => setFormParametros({ ...formParametros, comissionado_2: e.target.value })} />
<SelectPrestador campo="comissionado_2_beneficiario_id" label="Comissionado 2" />
</div>

                                        <div key="custo_operacional" style={styles.campoParametro}>
                                            <label style={styles.labelParametro}>Custo Operacional (%)</label>
<span style={styles.igualParametro}>=</span>
<input style={{ ...styles.input, ...styles.inputPct }} type="number" step="0.01" value={formParametros.custo_operacional} onChange={(e) => setFormParametros({ ...formParametros, custo_operacional: e.target.value })} />
<SelectPrestador campo="custo_operacional_beneficiario_id" label="Custo Operacional" />
</div>

                                        <div key="outros" style={styles.campoParametro}>
                                            <label style={styles.labelParametro}>Outros (%)</label>
<span style={styles.igualParametro}>=</span>
<input style={{ ...styles.input, ...styles.inputPct }} type="number" step="0.01" value={formParametros.outros} onChange={(e) => setFormParametros({ ...formParametros, outros: e.target.value })} />
<SelectPrestador campo="outros_beneficiario_id" label="Outros" />
</div>

                                        {(() => {
                                            const { margem, margemPct, venda, custo, deducoes } = calcularMargem();
                                            return (
                                                <div style={styles.resumoMargem}>
                                                    <h5 style={styles.resumoTitulo}>📊 Resumo da Margem</h5>
                                                    <div style={styles.resumoLinha}><span>Valor de Venda</span><span>R$ {venda.toFixed(2).replace('.', ',')}</span></div>
                                                    <div style={styles.resumoLinha}><span>Custo do Produto</span><span>- R$ {custo.toFixed(2).replace('.', ',')}</span></div>
                                                    <div style={styles.resumoLinha}><span>Total Deduções</span><span>- R$ {deducoes.toFixed(2).replace('.', ',')}</span></div>
                                                    <div style={{ ...styles.resumoLinha, ...styles.resumoDestaque }}>
                                                        <span>Margem</span>
                                                        <span style={{ color: margem >= 0 ? '#22c55e' : '#ef4444' }}>
                                                            R$ {margem.toFixed(2).replace('.', ',')} ({margemPct.toFixed(2)}%)
                                                        </span>
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                    </div>
                                )}

                                <button style={styles.botaoSalvar} onClick={async () => {
                                    try {
                                        await api.patch(`/maquinas/${maquinaSelecionada.numero_serie}`, {
                                            ...formEdicao,
                                            custo_aquisicao: formEdicao.custo_aquisicao ? parseFloat(String(formEdicao.custo_aquisicao).replace(',', '.')) : null,
                                            valor_unitario_atual: formEdicao.valor_unitario_atual ? parseFloat(String(formEdicao.valor_unitario_atual).replace(',', '.')) : null,
                                            vol1: parseFloat(formOperacional.vol1),
                                            vol2: parseFloat(formOperacional.vol2),
                                            fat1: parseFloat(formOperacional.fat1),
                                            fat2: parseFloat(formOperacional.fat2),
                                            mlx_segundo: parseFloat(formOperacional.mlx_segundo),
                                            data_vigencia: dataEfetiva,
                                        });
                                        if (mostrarParametros(formEdicao)) {
                                            const payload = {
                                                icms: parseFloat(formParametros.icms),
                                                pis: parseFloat(formParametros.pis),
                                                cofins: parseFloat(formParametros.cofins),
                                                logistico: parseFloat(formParametros.logistico),
                                                comissionado_1: parseFloat(formParametros.comissionado_1),
                                                comissionado_2: parseFloat(formParametros.comissionado_2),
                                                custo_operacional: parseFloat(formParametros.custo_operacional),
                                                outros: formParametros.outros === '' ? null : parseFloat(formParametros.outros),
                                                logistico_beneficiario_id: formParametros.logistico_beneficiario_id || null,
                                                comissionado_1_beneficiario_id: formParametros.comissionado_1_beneficiario_id || null,
                                                comissionado_2_beneficiario_id: formParametros.comissionado_2_beneficiario_id || null,
                                                custo_operacional_beneficiario_id: formParametros.custo_operacional_beneficiario_id || null,
                                                outros_beneficiario_id: formParametros.outros_beneficiario_id || null,
                                            };
                                            if (parametrosExistem) {
                                                await api.patch(`/parametros/${maquinaSelecionada.numero_serie}`, payload);
                                            } else {
                                                await api.post(`/parametros/${maquinaSelecionada.numero_serie}`, payload);
                                            }
                                        }
                                        alert('Máquina atualizada com sucesso!');
                                        setEditando(false);
                                        const resMaquina = await api.get(`/maquinas/${maquinaSelecionada.numero_serie}`);
                                        setMaquinaSelecionada(resMaquina.data);
                                        carregarHistoricoVinculo(maquinaSelecionada.numero_serie);
                                        const res = await api.get('/maquinas');
                                        setMaquinas(res.data);
                                    } catch {
                                        alert('Erro ao atualizar máquina.');
                                    }
                                }}>
                                    Salvar Alterações
                                </button>
                            </div>
                        )}
                    </div>
                )}

                {carregando ? (
                    <p style={styles.mensagem}>Carregando...</p>
                ) : maquinas.length === 0 ? (
                    <p style={styles.mensagem}>Nenhuma máquina cadastrada.</p>
                ) : (
                    <table style={styles.tabela}>
                        <thead>
                            <tr>
                                <th style={styles.th}>Serial</th>
                                <th style={styles.th}>Status</th>
                                <th style={styles.th}>Cliente</th>
                                <th style={styles.th}>Vendedor</th>
                                <th style={styles.th}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                        <span>Ações</span>
                                        {elegiveisComprovante.length > 0 && (
                                            <input
                                                type="checkbox"
                                                title="Selecionar todas para impressão"
                                                checked={todasSelecionadas}
                                                onChange={alternarTodasSelecionadas}
                                                onClick={(e) => e.stopPropagation()}
                                            />
                                        )}
                                    </div>
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {maquinas.map((m) => (
                                <tr key={m.id} style={{ ...styles.tr, cursor: 'pointer' }} onClick={async () => {
                                    const res = await api.get(`/maquinas/${m.numero_serie}`);
                                    setMaquinaSelecionada(res.data);
                                    setFormEdicao(res.data);
                                    setEditando(false);
                                    setDataEfetiva(hojeLocal());
                                    carregarParametros(m.numero_serie);
                                    carregarHistoricoVinculo(m.numero_serie);
                                }}>
                                    <td style={styles.td}>{m.numero_serie}</td>
                                    <td style={styles.td}>
                                        <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: corStatus(m.status), marginRight: '8px' }}></span>
                                        {m.status}
                                    </td>
                                    <td style={styles.td}>{m.nome_cliente || '—'}</td>
                                    <td style={styles.td}>{m.nome_vendedor ? `${m.nome_vendedor} (${m.carteira_vendedor})` : '—'}</td>
                                    <td style={styles.td}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            {montarEnderecoMaquina(m) && (
                                                <button
                                                    title="Como chegar (Google Maps / Waze)"
                                                    style={styles.botaoImprimir}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        setMenuMapa(m);
                                                    }}
                                                >
                                                    📍
                                                </button>
                                            )}
                                            {podeImprimirComprovante(m) && (
                                                <>
                                                    <button
                                                        title="Imprimir comprovante de abastecimento"
                                                        style={styles.botaoImprimir}
                                                        onClick={(e) => {
                                                            e.stopPropagation();
                                                            window.open(`/maquinas/${m.numero_serie}/comprovante`, '_blank');
                                                        }}
                                                    >
                                                        🖨️
                                                    </button>
                                                    <input
                                                        type="checkbox"
                                                        title="Selecionar para impressão em lote"
                                                        checked={selecionadas.has(m.numero_serie)}
                                                        onChange={() => alternarSelecionada(m.numero_serie)}
                                                        onClick={(e) => e.stopPropagation()}
                                                    />
                                                </>
                                            )}
                                        </div>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )}
            </div>
        </div>
    );
}

const styles = {
    container: { backgroundColor: '#0f172a', minHeight: '100vh', color: '#f1f5f9' },
    header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 32px', backgroundColor: '#1e293b', borderBottom: '1px solid #334155' },
    titulo: { color: '#38bdf8', margin: 0 },
    botaoVoltar: { padding: '8px 16px', backgroundColor: '#334155', color: '#f1f5f9', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' },
    conteudo: { padding: '40px 32px' },
    pageTitulo: { color: '#f1f5f9', marginBottom: 0 },
    mensagem: { color: '#94a3b8' },
    tabela: { width: '100%', borderCollapse: 'collapse' },
    th: { textAlign: 'left', padding: '12px 16px', backgroundColor: '#1e293b', color: '#94a3b8', fontSize: '13px', borderBottom: '1px solid #334155' },
    tr: { borderBottom: '1px solid #1e293b' },
    td: { padding: '12px 16px', color: '#f1f5f9', fontSize: '14px' },
    topBar: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' },
    botaoNovo: { padding: '10px 20px', backgroundColor: '#0ea5e9', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px' },
    form: { backgroundColor: '#1e293b', borderRadius: '12px', padding: '24px', marginBottom: '32px', display: 'flex', flexDirection: 'column', gap: '12px' },
    formTitulo: { color: '#38bdf8', margin: '0 0 8px 0' },
    input: { padding: '10px 14px', backgroundColor: '#0f172a', color: '#f1f5f9', border: '1px solid #334155', borderRadius: '8px', fontSize: '14px', width: '100%', boxSizing: 'border-box' },
    botaoSalvar: { padding: '12px', backgroundColor: '#22c55e', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '15px', marginTop: '8px' },
    painel: { backgroundColor: '#1e293b', borderRadius: '12px', padding: '24px', marginBottom: '32px' },
    painelHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' },
    painelTitulo: { color: '#38bdf8', margin: 0 },
    painelGrid: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' },
    painelCampo: { display: 'flex', flexDirection: 'column', gap: '4px' },
    painelLabel: { color: '#94a3b8', fontSize: '12px', textTransform: 'uppercase' },
    botaoEditar: { padding: '8px 16px', backgroundColor: '#f59e0b', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' },
    botaoFechar: { padding: '8px 16px', backgroundColor: '#334155', color: '#f1f5f9', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold' },
    secaoParametros: { backgroundColor: '#0f172a', borderRadius: '10px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '10px', border: '1px solid #334155' },
    secaoTitulo: { color: '#38bdf8', margin: '0 0 8px 0', fontSize: '15px' },
    secaoDesc: { color: '#94a3b8', fontSize: '12px', margin: '0 0 8px 0' },
    campoParametro: { display: 'flex', flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: '8px' },
    labelParametro: { color: '#94a3b8', fontSize: '12px', textTransform: 'uppercase', width: '190px', flexShrink: 0 },
    igualParametro: { color: '#94a3b8', fontSize: '14px' },
    inputPct: { width: '110px', flexShrink: 0 },
    resumoMargem: { backgroundColor: '#1e293b', borderRadius: '8px', padding: '16px', marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px', border: '1px solid #334155' },
    resumoTitulo: { color: '#f1f5f9', margin: '0 0 8px 0', fontSize: '14px' },
    resumoLinha: { display: 'flex', justifyContent: 'space-between', fontSize: '14px', color: '#cbd5e1' },
    resumoDestaque: { borderTop: '1px solid #334155', paddingTop: '8px', fontWeight: 'bold', color: '#f1f5f9' },
    secaoOperadores: { backgroundColor: '#0f172a', borderRadius: '10px', padding: '20px', marginTop: '20px', border: '1px solid #334155' },
    operadoresList: { display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '8px' },
    operadorItem: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', backgroundColor: '#1e293b', padding: '8px 12px', borderRadius: '8px', fontSize: '14px' },
    botaoRemover: { padding: '4px 10px', backgroundColor: '#ef4444', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' },
    botaoAdicionar: { padding: '10px 16px', backgroundColor: '#22c55e', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px', whiteSpace: 'nowrap' },
    botaoImprimir: { padding: '6px 10px', backgroundColor: '#334155', color: '#f1f5f9', border: '1px solid #475569', borderRadius: '6px', cursor: 'pointer', fontSize: '14px', lineHeight: 1 },
    botaoImprimirLote: { padding: '10px 16px', backgroundColor: '#0ea5e9', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px', whiteSpace: 'nowrap' },
    botaoFolha: { padding: '10px 16px', backgroundColor: '#334155', color: '#f1f5f9', border: '1px solid #475569', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '14px', whiteSpace: 'nowrap' },
    botaoMapaHeader: { padding: '8px 16px', backgroundColor: '#334155', color: '#f1f5f9', border: '1px solid #475569', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', whiteSpace: 'nowrap' },
    botaoGoogleMaps: { padding: '13px', backgroundColor: '#1a73e8', color: '#fff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '15px', width: '100%' },
    botaoWaze: { padding: '13px', backgroundColor: '#33ccff', color: '#0f172a', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold', fontSize: '15px', width: '100%' },
    modalOverlay: { position: 'fixed', inset: 0, backgroundColor: 'rgba(15,23,42,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: '16px' },
    modalCard: { backgroundColor: '#1e293b', borderRadius: '12px', padding: '24px', width: '100%', maxWidth: '420px', display: 'flex', flexDirection: 'column', gap: '12px', border: '1px solid #334155' },
};