// Folha genérica de abastecimento de emergência: sem dados da API, tudo em branco
// para preenchimento à caneta. Duas vias por folha A4.

const VIAS = ['1ª via — local / cliente', '2ª via — Alquimis'];
const QUANTIDADES = ['5 L', '10 L', '15 L', '20 L'];
const MOTIVOS = ['Falta de produto', 'Máquina parada', 'Reposição extra'];

const Campo = ({ rotulo, estilo }) => (
    <div className="f" style={estilo}>
        <div className="k">{rotulo}</div>
        <div className="line" />
    </div>
);

const Opcao = ({ texto }) => (
    <span><span className="box" />{texto}</span>
);

const Outro = ({ largura, sufixo }) => (
    <span className="out">
        <span><span className="box" />Outro:</span>
        <i style={largura ? { width: largura } : undefined} />
        {sufixo}
    </span>
);

function Via({ tag }) {
    return (
        <div className="via">
            <div className="head">
                <div>
                    <div className="mark">Blend<b>Pro</b></div>
                    <div className="sub">Alquimis Química Industrial · Sistema de Gestão de Diluição</div>
                </div>
                <div className="meta">
                    <div className="title">Folha de Abastecimento — Emergência</div>
                    <span className="tag">{tag}</span>
                </div>
            </div>

            <div>
                <div className="sec-label">Local</div>
                <div className="row c3">
                    <Campo rotulo="Cliente / Local" />
                    <Campo rotulo="Cidade / UF" />
                    <Campo rotulo="Contato no local" />
                </div>
                <div className="row" style={{ gridTemplateColumns: '1fr' }}>
                    <Campo rotulo="Endereço" />
                </div>
            </div>

            <div>
                <div className="sec-label">Dados da máquina</div>
                <div className="row c2">
                    <Campo rotulo="Número de série" />
                    <Campo rotulo="Modelo" />
                </div>
            </div>

            <div>
                <div className="sec-label">Registro do abastecimento</div>
                <div className="row c4">
                    <Campo rotulo="Data" />
                    <Campo rotulo="Horário" />
                    <Campo rotulo="Operador responsável" estilo={{ gridColumn: 'span 2' }} />
                </div>
                <div className="opts">
                    <span className="t">Quantidade abastecida</span>
                    {QUANTIDADES.map((q) => <Opcao key={q} texto={q} />)}
                    <Outro sufixo=" L" />
                </div>
                <div className="opts" style={{ marginTop: '2mm' }}>
                    <span className="t">Motivo</span>
                    {MOTIVOS.map((m) => <Opcao key={m} texto={m} />)}
                    <Outro largura="30mm" />
                </div>
            </div>

            <div className="f">
                <div className="k">Observações</div>
                <div className="line" />
                <div className="line" />
            </div>

            <div className="sigs">
                <div className="sig">Assinatura do operador</div>
                <div className="sig">Assinatura / carimbo do cliente</div>
            </div>
        </div>
    );
}

export default function FolhaEmergencia() {
    return (
        <>
            <style>{estilos}</style>

            <div className="toolbar">
                <span>Folha genérica de emergência · 2 vias por folha A4 · imprimir em escala 100%</span>
                <button onClick={() => window.print()}>Imprimir</button>
            </div>

            <div className="folha">
                <Via tag={VIAS[0]} />
                <div className="corte"><span>✂ corte aqui</span></div>
                <Via tag={VIAS[1]} />
            </div>
        </>
    );
}

const estilos = `
  :root { --ink:#101215; --soft:#2f333a; --faint:#5c6068; --accent:#17475e; --accent-soft:#e4edf1; }
  * { box-sizing: border-box; }
  html, body { margin:0; padding:0; }
  body { background:#e7e9ec; font-family: Arial, Helvetica, sans-serif; color:var(--ink);
         display:flex; flex-direction:column; align-items:center; gap:12px; padding:20px 0 40px; }

  .toolbar { width:210mm; max-width:100%; display:flex; justify-content:space-between; align-items:center; font-size:12.5px; color:var(--soft); }
  .toolbar button { border:1px solid #82878f; background:#fff; padding:6px 14px; border-radius:4px; font:inherit; font-size:12px; cursor:pointer; }

  .folha { width:210mm; height:297mm; background:#fff; padding:7mm 11mm 6mm; display:flex; flex-direction:column;
           box-shadow:0 1px 2px rgba(0,0,0,.08), 0 18px 40px -12px rgba(0,0,0,.35); }

  .via { height:137mm; display:flex; flex-direction:column; gap:2.4mm; }
  .corte { height:0; border-top:1.5px dashed #82878f; margin:2.2mm 0; position:relative; }
  .corte span { position:absolute; top:-6px; left:50%; transform:translateX(-50%); background:#fff; padding:0 8px;
                font-size:8px; color:var(--faint); letter-spacing:.08em; text-transform:uppercase; }

  .head { display:flex; justify-content:space-between; align-items:flex-end; border-bottom:2px solid var(--accent); padding-bottom:2mm; }
  .mark { font-size:18px; font-weight:800; color:var(--accent); letter-spacing:-.01em; }
  .mark b { color:var(--ink); }
  .sub { font-size:8.5px; color:var(--faint); }
  .meta { text-align:right; }
  .title { font-size:12px; font-weight:800; text-transform:uppercase; letter-spacing:.05em; }
  .tag { display:inline-block; background:var(--accent); color:#fff; font-size:8.5px; font-weight:800; text-transform:uppercase;
         letter-spacing:.06em; padding:2px 8px; border-radius:2px; margin-top:2px; }

  .sec-label { font-size:8.5px; font-weight:800; text-transform:uppercase; letter-spacing:.07em; color:var(--accent);
               background:var(--accent-soft); padding:1.2mm 2mm; margin-bottom:1.6mm; }

  .row { display:grid; gap:3mm; margin-bottom:1.8mm; }
  .c2 { grid-template-columns: 1fr 1fr; }
  .c3 { grid-template-columns: 2fr 1fr 1fr; }
  .c4 { grid-template-columns: 1fr 1fr 1fr 1fr; }
  .f .k { font-size:8px; font-weight:800; text-transform:uppercase; letter-spacing:.06em; color:var(--faint); }
  .f .line { border-bottom:1.3px solid var(--soft); height:6.4mm; }

  .opts { display:flex; flex-wrap:wrap; gap:1.5mm 5mm; align-items:center; font-size:10.5px; margin-top:1mm; }
  .opts .t { font-size:8px; font-weight:800; text-transform:uppercase; letter-spacing:.06em; color:var(--faint); margin-right:1mm; }
  .box { display:inline-block; width:3.6mm; height:3.6mm; border:1.3px solid var(--soft); margin-right:1.4mm; vertical-align:-0.7mm; border-radius:.5mm; }
  .opts .out { display:inline-flex; align-items:flex-end; gap:1.4mm; }
  .opts .out i { display:inline-block; width:22mm; border-bottom:1.3px solid var(--soft); height:4mm; }

  .sigs { display:grid; grid-template-columns:1fr 1fr; gap:8mm; margin-top:auto; padding-top:2mm; }
  .sig { border-top:1.3px solid var(--soft); padding-top:1mm; font-size:8.5px; color:var(--faint); text-transform:uppercase; letter-spacing:.05em; text-align:center; height:11mm; }

  @media print {
    body { background:#fff; padding:0; display:block; }
    .toolbar { display:none; }
    .folha { box-shadow:none; margin:0; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    @page { size:A4 portrait; margin:0; }
  }
`;
