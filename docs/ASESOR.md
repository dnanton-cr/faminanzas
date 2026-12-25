# Asesor familiar

Vista solo para administradores, con datos reales. Calcula todo en el navegador (`js/advisor.js`); no usa IA ni envía datos.

- **Flujo mensual:** promedio de los últimos 3 meses completos con ingresos y gastos; si no hay, el mes en curso (marcado como parcial).
- **Objetivos:** apartar al mes = lo que falta ÷ meses hasta la fecha. Las metas de ingreso mensual no se reparten; las de patrimonio no se suman al total.
- **Próximos pasos:** hasta 5, por reglas fijas. "Crear tarea" abre el editor para elegir responsable y fecha.
- **Copiar resumen:** incluye cifras, categorías y nombres de objetivos; no incluye correos, integrantes, contactos, minutas ni nombres de tareas, deudas o inversiones.

Límite conocido: si el aporte a un objetivo ya está dentro de los gastos, se cuenta dos veces.
