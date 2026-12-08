(function () {
  "use strict";

  if (window.__payeerGuideLoaded) return;
  window.__payeerGuideLoaded = true;

  const bookSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>';

  const style = document.createElement("style");
  style.textContent = `
    .payeer-guide-btn {
      position: fixed;
      right: 18px;
      bottom: 18px;
      z-index: 9998;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 12px 16px;
      border: 1px solid rgba(0, 94, 159, 0.2);
      border-radius: 999px;
      background: #005e9f;
      color: #fff;
      font: 600 0.92rem/1 "Segoe UI", system-ui, -apple-system, sans-serif;
      box-shadow: 0 10px 30px rgba(0, 52, 90, 0.25);
      cursor: pointer;
    }
    .payeer-guide-btn:hover { background: #0077c8; }
    .payeer-guide-btn:focus-visible,
    [data-payeer-guide-open]:focus-visible { outline: 3px solid #7dd3fc; outline-offset: 3px; }
    .payeer-guide-icon { display: inline-flex; align-items: center; justify-content: center; }
    .payeer-guide-icon svg { width: 1.15em; height: 1.15em; display: block; }
    .payeer-guide-dialog {
      width: min(780px, calc(100vw - 28px));
      max-height: min(88vh, 920px);
      margin: auto;
      padding: 0;
      border: 0;
      border-radius: 20px;
      background: #fff;
      color: #141a22;
      box-shadow: 0 24px 80px rgba(0, 35, 70, 0.35);
      overflow: hidden;
    }
    .payeer-guide-dialog::backdrop {
      background: rgba(7, 20, 35, 0.62);
      backdrop-filter: blur(3px);
    }
    .payeer-guide-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 14px;
      padding: 18px 20px;
      background: linear-gradient(135deg, #005e9f, #0095e8);
      color: #fff;
    }
    .payeer-guide-kicker {
      font-size: 0.72rem;
      font-weight: 700;
      letter-spacing: 1.4px;
      opacity: 0.82;
      margin-bottom: 5px;
    }
    .payeer-guide-head h2 {
      margin: 0;
      font-size: 1.25rem;
      line-height: 1.25;
    }
    .payeer-guide-head h2 .payeer-guide-icon {
      margin-right: 7px;
      vertical-align: -2px;
    }
    .payeer-guide-close {
      flex: 0 0 auto;
      width: 34px;
      height: 34px;
      border: 1px solid rgba(255, 255, 255, 0.35);
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.12);
      color: #fff;
      font-size: 1rem;
      cursor: pointer;
    }
    .payeer-guide-close:hover { background: rgba(255, 255, 255, 0.24); }
    .payeer-guide-body {
      max-height: calc(88vh - 86px);
      overflow-y: auto;
      padding: 20px;
      font: 400 0.95rem/1.6 "Segoe UI", system-ui, -apple-system, sans-serif;
    }
    .payeer-guide-body h3 {
      margin: 22px 0 8px;
      color: #005e9f;
      font-size: 1.02rem;
    }
    .payeer-guide-body h3:first-child { margin-top: 0; }
    .payeer-guide-body p { margin: 0 0 10px; }
    .payeer-guide-body ul,
    .payeer-guide-body ol { margin: 0 0 12px; padding-left: 1.25rem; }
    .payeer-guide-body li { margin: 5px 0; }
    .payeer-guide-body table {
      width: 100%;
      margin: 8px 0 14px;
      border-collapse: collapse;
      font-size: 0.9rem;
    }
    .payeer-guide-body th,
    .payeer-guide-body td {
      padding: 8px 9px;
      border-bottom: 1px solid #e2e8f0;
      text-align: left;
      vertical-align: top;
    }
    .payeer-guide-body th { background: #f7fafc; color: #334155; }
    .payeer-guide-body a { color: #005e9f; font-weight: 600; }
    .payeer-guide-body code {
      padding: 1px 5px;
      border-radius: 4px;
      background: #f1f5f9;
      font-size: 0.86em;
    }
    .payeer-guide-note,
    .payeer-guide-warn {
      margin: 12px 0;
      padding: 11px 13px;
      border-radius: 10px;
      font-size: 0.9rem;
    }
    .payeer-guide-note { background: #f1f7ff; border-left: 4px solid #0095e8; }
    .payeer-guide-warn { background: #fff7ed; border-left: 4px solid #f59e0b; }
    .payeer-guide-body details {
      margin: 8px 0;
      padding: 10px 12px;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
    }
    .payeer-guide-body summary { cursor: pointer; font-weight: 600; }
    @media (max-width: 560px) {
      .payeer-guide-btn { right: 12px; bottom: 12px; padding: 10px 13px; font-size: 0.82rem; }
      .payeer-guide-body { padding: 16px; }
      .payeer-guide-body table { font-size: 0.84rem; }
    }
  `;
  document.head.appendChild(style);

  const button = document.createElement("button");
  button.type = "button";
  button.className = "payeer-guide-btn";
  button.setAttribute("aria-haspopup", "dialog");
  button.innerHTML = '<span class="payeer-guide-icon" aria-hidden="true">' + bookSvg + '</span><span>Cómo funciona</span>';
  document.body.appendChild(button);

  const dialog = document.createElement("dialog");
  dialog.className = "payeer-guide-dialog";
  dialog.setAttribute("aria-labelledby", "payeerGuideTitle");
  dialog.innerHTML = `
    <header class="payeer-guide-head">
      <div>
        <div class="payeer-guide-kicker">PAYEER // NEXUS</div>
        <h2 id="payeerGuideTitle"><span class="payeer-guide-icon" aria-hidden="true">${bookSvg}</span>Cómo funciona y cómo ganas</h2>
      </div>
      <button class="payeer-guide-close" type="button" data-guide-close aria-label="Cerrar guía" autofocus>✕</button>
    </header>
    <div class="payeer-guide-body">
      <p>Payeer Nexus combina una <strong>pasarela de pagos</strong> con un sistema de <strong>minería de PAYN</strong> en Polygon. Aquí tienes el recorrido completo, sin letra pequeña.</p>

      <div class="payeer-guide-note">
        <strong>Estado actual:</strong> la minería PAYN v2 está activa en Polygon mainnet. La pasarela de pagos sigue en modo demo hasta configurar un proveedor real (Stripe, OrcaRail, Circle o BTCPay); los pagos demo no mueven dinero. La comisión de minería en POL se muestra en la página; si es 0, el cobro no tiene fee.
      </div>

      <h3>1. Conecta tu wallet</h3>
      <ol>
        <li>Abre <strong>Minería PAYN</strong> y pulsa <strong>Conectar billetera</strong>.</li>
        <li>En desktop, escanea el QR con MetaMask. En móvil, elige <strong>Mobile</strong>: MetaMask se abre para aprobar y vuelve sola a Payeer.</li>
        <li>Si abres Payeer dentro del navegador de MetaMask, la conexión es instantánea.</li>
        <li>Necesitas <strong>POL</strong> en Polygon para pagar el gas de cada cobro. El contrato paga PAYN, no POL.</li>
      </ol>

      <h3>2. Mina PAYN</h3>
      <p>La minería mide tu aporte a la red con cinco tipos de unidades. Payeer calcula un <strong>score</strong> con ellas y el contrato lo convierte en recompensa usando un vale firmado:</p>
      <table>
        <thead><tr><th>Unidad</th><th>Peso</th><th>Qué representa</th></tr></thead>
        <tbody>
          <tr><td>Relay</td><td>×5</td><td>Mensajes retransmitidos</td></tr>
          <tr><td>Store</td><td>×8</td><td>Datos almacenados</td></tr>
          <tr><td>Uptime</td><td>×1</td><td>Tiempo disponible</td></tr>
          <tr><td>Call</td><td>×10</td><td>Llamadas atendidas</td></tr>
          <tr><td>Reputation</td><td>×3</td><td>Reputación de la red</td></tr>
        </tbody>
      </table>
      <p><strong>Límites:</strong> máximo <strong>1.000 PAYN</strong> por cobro, <strong>1 cobro por hora</strong> (3.600 s de cooldown) y un tope anual de <strong>100.000 PAYN en total</strong>. El pool de minería es de <strong>900.000 PAYN</strong>; la recompensa por unidad se reduce a la mitad cada año (halving).</p>
      <p><strong>Ejemplo (sin contar la comisión de minería en POL):</strong> si tu cobro vale 1.000 PAYN y tienes referido, recibes <strong>900 PAYN</strong>; tu referidor recibe <strong>50 PAYN</strong>; el owner recibe <strong>50 PAYN</strong>.</p>
      <p class="payeer-guide-note"><strong>Pool finito:</strong> los 900.000 PAYN del pool se entregan según se mina. Si el pool llega a 0, la minería deja de pagar hasta que se reponga; el token sigue existiendo y circulando.</p>

      <h3>3. Cómo se reparte cada cobro</h3>
      <table>
        <thead><tr><th>Escenario</th><th>Tú</th><th>Owner</th><th>Referidor</th></tr></thead>
        <tbody>
          <tr><td>Con referido</td><td><strong>90%</strong></td><td>5%</td><td>5%</td></tr>
          <tr><td>Sin referido</td><td><strong>95%</strong></td><td>5%</td><td>—</td></tr>
        </tbody>
      </table>
      <p>El split de PAYN se ejecuta <strong>on-chain</strong> en el contrato v2, en la misma transacción. Aparte, puede existir una comisión de minería en POL (se muestra en la página); esa comisión no forma parte del split de PAYN.</p>

      <h3>4. Invita y gana</h3>
      <p>Hay varias formas de ganar por referidos:</p>
      <table>
        <thead><tr><th>Programa</th><th>Recompensa</th><th>Estado</th></tr></thead>
        <tbody>
          <tr><td>Minería PAYN</td><td><strong>5%</strong> de cada cobro de tu referido, on-chain</td><td>Activo</td></tr>
          <tr><td>Comisión de minería en POL</td><td><strong>20%</strong> de la comisión de minería, como crédito en POL</td><td>Si la comisión está activa</td></tr>
          <tr><td>Comercios del gateway</td><td><strong>20%</strong> de la comisión de cada venta</td><td>Al activar la pasarela en producción</td></tr>
        </tbody>
      </table>
      <ol>
        <li>Conecta tu wallet y copia tu <strong>link de referido</strong> en “Ganancias y referidos”.</li>
        <li>Compártelo. Cada persona que entre con tu link queda asociada a ti.</li>
        <li>Cuando esa persona cobra, el contrato te paga el <strong>5%</strong> de su recompensa. Si hay comisión de minería en POL, tu crédito del <strong>20%</strong> se acumula y el owner lo liquida.</li>
      </ol>
      <p>El referido no es obligatorio. Sin referido, recibes el <strong>95%</strong> del cobro y el owner el 5%.</p>

      <h3>5. Tokenomics de PAYN</h3>
      <table>
        <tbody>
          <tr><th>Token</th><td>Payeer Nexus (PAYN)</td></tr>
          <tr><th>Red</th><td>Polygon mainnet · chainId 137</td></tr>
          <tr><th>Suministro total</th><td>1.000.000 PAYN</td></tr>
          <tr><th>Owner al despliegue</th><td>100.000 PAYN</td></tr>
          <tr><th>Pool de minería</th><td>900.000 PAYN</td></tr>
          <tr><th>Decimales</th><td>18</td></tr>
          <tr><th>Contrato</th><td><a href="https://polygonscan.com/token/0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a" target="_blank" rel="noopener">0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a</a></td></tr>
        </tbody>
      </table>

      <h3>6. Cómo reclamar, paso a paso</h3>
      <ol>
        <li>Conecta MetaMask y pulsa <strong>Importar PAYN</strong> para ver el token en tu wallet.</li>
        <li>Escribe tus unidades (o usa <strong>Máximo por cobro</strong>) y revisa la recompensa estimada.</li>
        <li>Pulsa <strong>Reclamar recompensa</strong>. Payeer firma un vale y MetaMask te pide confirmar la transacción.</li>
        <li>Espera la confirmación en Polygon. El contrato marca el vale como usado para evitar dobles cobros.</li>
      </ol>
      <p class="payeer-guide-note">Cada vale es único y tiene vencimiento. Si rechazas la transacción o el gas es insuficiente, no se cobra nada.</p>

      <h3>7. La pasarela de pagos</h3>
      <p>Payeer también permite crear <strong>payment intents</strong> con Stripe, OrcaRail, Circle o BTCPay. En producción, el cliente paga, el proveedor confirma por webhook y el pago queda registrado. Mientras no haya credenciales de proveedor, la app funciona en <strong>modo demo</strong>: sirve para probar el flujo, pero no cobra dinero real.</p>

      <h3>8. Preguntas frecuentes</h3>
      <details><summary>¿Necesito invertir para minar?</summary><p>No. Solo necesitas una wallet en Polygon y POL para el gas. La recompensa se paga en PAYN.</p></details>
      <details><summary>¿Cuánto puedo ganar?</summary><p>Depende del pool, del halving y de tus unidades. El contrato limita cada cobro a 1.000 PAYN, permite un cobro por hora y limita la emisión total a 100.000 PAYN al año.</p></details>
      <details><summary>¿El token se puede agotar?</summary><p>El suministro total es fijo: 1.000.000 PAYN y no se puede acuñar más. Lo que se puede agotar es el pool de minería de 900.000 PAYN: cada cobro sale de ahí. Si el pool llega a 0, la minería deja de pagar hasta que se reponga; el token sigue existiendo y circulando.</p></details>
      <details><summary>¿PAYN vale dinero?</summary><p>PAYN es un token de recompensa, no dinero fiat. Su valor depende de que exista mercado y liquidez. No hay ganancias garantizadas.</p></details>
      <details><summary>¿Dónde veo mi saldo y mis cobros?</summary><p>En tu wallet (importa PAYN) y en <a href="https://polygonscan.com/token/0x968F73eDAeb93b7Be4F73bed105e6ad62B3fD80a" target="_blank" rel="noopener">Polygonscan</a>.</p></details>

      <div class="payeer-guide-warn">
        <strong>Riesgo:</strong> la minería y los pagos implican contratos inteligentes y costos de gas. PAYN no es dinero ni una inversión garantizada. Usa solo fondos que puedas permitirte perder y verifica siempre la red Polygon mainnet (chainId 137).
      </div>
    </div>
  `;
  document.body.appendChild(dialog);

  function openGuide() {
    if (dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    document.body.style.overflow = "hidden";
  }

  function closeGuide() {
    if (typeof dialog.close === "function") dialog.close();
    else dialog.removeAttribute("open");
    document.body.style.overflow = "";
  }

  button.addEventListener("click", openGuide);
  document.addEventListener("click", (event) => {
    if (event.target.closest && event.target.closest("[data-payeer-guide-open]")) openGuide();
  });
  document.addEventListener("keydown", (event) => {
    const trigger = event.target.closest && event.target.closest("[data-payeer-guide-open]");
    if (!trigger || trigger.tagName === "BUTTON" || trigger.tagName === "A") return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openGuide();
    }
  });
  dialog.querySelector("[data-guide-close]").addEventListener("click", closeGuide);
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeGuide();
  });
  dialog.addEventListener("close", () => {
    document.body.style.overflow = "";
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && dialog.open) closeGuide();
  });
})();
