# Cumplimiento: KYC, AML y licencias

> Este documento es una lista de trabajo, no asesoría legal. La revisión de
> licencias y AML por país debe hacerla un abogado especializado antes de
> operar con dinero real.

## Estado actual

- La pasarela funciona en **modo demo**. No mueve dinero real.
- No se anuncia como entidad regulada ni como proveedor de servicios de pago.
- PAYN es un token de recompensa; no es dinero fiat ni una inversión garantizada.
- La portada muestra un aviso visible hasta completar esta lista.

## Bloqueantes antes de cobrar dinero real

1. **Entidad y licencias por país**
   - Definir en qué países se opera y bajo qué figura (PSP, agente, comercio).
   - Verificar requisitos de licencia local y de pasarela (p. ej. UE PSD2,
     Reino Unido FCA, EE. UU. money transmitter, LATAM según país).
   - Revisar el contrato con cada proveedor (Stripe, OrcaRail, Circle, BTCPay)
     y sus restricciones de entidad y jurisdicción.

2. **Programa AML/CFT**
   - Oficial de cumplimiento designado y responsable.
   - Política de KYC por niveles (básico, reforzado) y umbrales de activación.
   - Screening de sanciones (OFAC, UE, ONU) y listas PEP.
   - Monitoreo de transacciones, reglas de alerta y reporte de operaciones
     sospechosas (SAR/STR) según el país.
   - Conservación de registros y plazos legales.

3. **KYC técnico**
   - Verificación de identidad y de titularidad de la wallet.
   - Límites por usuario y por nivel de verificación.
   - Bloqueo de países sancionados y de direcciones en listas.

4. **Protección de datos y consumidor**
   - Base legal para tratar datos personales (GDPR u homóloga).
   - Términos, política de privacidad y de reembolsos.
   - Divulgación clara de tarifas (una sola tabla), riesgos y custodia.

5. **Tributario y contable**
   - Tratamiento fiscal de comisiones y de recompensas PAYN.
   - Facturación y reporte según jurisdicción.

## Controles técnicos ya presentes

- Webhooks firmados y verificados por proveedor.
- Claves solo en variables de entorno.
- Idempotencia en creación de pagos.
- Límites de tasa por IP en pagos y vales.
- Registro de auditoría (`GET /api/audit`, protegido por `API_KEY`).
- Recompensas de minería verificadas en el servidor (modo `verified`).
- Referidos de un solo nivel, con tope del 5%.

## Controles pendientes

- KYC/AML real y screening de sanciones.
- Límites por usuario autenticado (hoy el límite es por IP).
- Persistencia completa en Postgres de créditos de referido y pagos.
- Revisión de seguridad del contrato desplegado y de la tokenomics.
