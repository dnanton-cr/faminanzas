# Asesor familiar

Vista solo para administradores, con datos reales. El resumen determinista se calcula en el navegador (`js/advisor.js`); no usa IA ni envía datos. El módulo de facturación registra uso manual y prepara borradores para revisión, sin enviar facturas ni cobrar automáticamente.

- **Flujo mensual:** promedio de los últimos 3 meses completos con ingresos y gastos; si no hay, el mes en curso (marcado como parcial).
- **Objetivos:** apartar al mes = lo que falta ÷ meses hasta la fecha. Las metas de ingreso mensual no se reparten; las de patrimonio no se suman al total.
- **Próximos pasos:** hasta 5, por reglas fijas. "Crear tarea" abre el editor para elegir responsable y fecha.
- **Copiar resumen:** incluye cifras, categorías y nombres de objetivos; no incluye correos, integrantes, contactos, minutas ni nombres de tareas, deudas o inversiones.

Límite conocido: si el aporte a un objetivo ya está dentro de los gastos, se cuenta dos veces.

## Ledger de uso de IA y facturación mensual

La sección **Facturación IA**, disponible solo para administradores, usa:

- `families/{familyId}/usageLedger/{entryId}`: entradas inmutables con `familyId`, `familyName`, `memberUid`, datos del integrante, `sessionId`, `executionId`, `occurredAt`, `month` (UTC), `provider`, `model`, tokens de entrada/cacheados/salida, tarifas por millón, ejecuciones y costos de workflow, herramientas/conectores, costo calculado y costo total reportado. El adaptador puede proporcionar un `id` seguro como clave de idempotencia para evitar duplicados al reintentar; los cargos de workflow deben registrarse una sola vez por ejecución.
- `families/{familyId}/invoices/{period}`: borradores mensuales con desglose por integrante, totales, entradas de auditoría y estados `draft` o `reviewed`.

El formulario manual permite registrar una interacción y capturar todas esas variables. Si se indica `totalCostUsd`, se usa como costo reportado y se conserva la diferencia como ajuste; si no, el costo se calcula con tokens y tarifas. El mes se agrupa en UTC y los importes se guardan en USD.

Las reglas solo permiten leer y escribir estas colecciones a administradores activos de la familia. La atribución del integrante debe corresponder a un miembro activo de esa misma familia. Los borradores pueden regenerarse al agregar uso mientras estén en estado `draft`; una factura `reviewed` queda como instantánea inmutable. La captura automática de una IA debe hacerse desde un backend de confianza con credenciales de servicio, no permiten que cada navegador de integrante escriba costos arbitrarios. Las facturas no se envían por correo, no se marcan como pagadas y no ejecutan cobros; la entrega y el cobro requieren una integración posterior revisada y autorizada. Publica `firestore.compatible.rules` antes de usar esta sección en producción.
