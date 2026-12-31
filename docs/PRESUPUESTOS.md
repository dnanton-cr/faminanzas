# Presupuestos de proyectos en JSON

Un archivo describe un proyecto (por ejemplo, el colegio de un hijo) para un año o para varios.
Se importa en **Proyectos → Importar presupuesto JSON** o en **Contabilidad → Presupuesto 2027 → Importar proyectos**.
Se pueden elegir varios archivos a la vez. Antes de guardar hay una vista previa.

## Ejemplo completo

```json
{
  "proyecto": "Colegio (nombre del hijo)",
  "persona": "Nombre",
  "categoria": "Educación",
  "version_esquema": "1.0",
  "moneda": "CRC",
  "anio_inicio": 2027,
  "mes_inicio": 1,
  "duracion_meses": 12,
  "categorias_mensuales": [
    { "id": "mensualidad", "nombre": "Mensualidad", "monto_mensual": 100000, "meses_activos": [1,2,3,4,5,6,7,8,9,10,11] }
  ],
  "pagos_anuales": [
    { "id": "matricula", "nombre": "Matrícula", "monto": 150000, "meses_pago_anual": [12] }
  ],
  "pagos_unicos": [
    { "id": "uniformes", "nombre": "Uniformes y útiles", "monto": 80000, "mes_pago": 1 }
  ],
  "ingresos_mensuales": []
}
```

La app descarga esta plantilla con **Proyectos → Descargar plantilla**.

## Campos

Obligatorios: `proyecto` y al menos una lista con montos.

| Campo | Uso | Si falta |
|---|---|---|
| `moneda` | `CRC`, `USD` o `EUR` | `CRC` |
| `anio_inicio` | Año del primer mes | Año actual |
| `mes_inicio` | Mes del primer pago (1-12) | 1 |
| `duracion_meses` (o `mes_fin`) | Hasta 120 meses | 12 |
| `categoria` | Categoría de Contabilidad contra la que se compara (puede ir en cada partida) | El nombre de cada partida |
| `persona` | Sugiere el responsable | Nombre entre paréntesis en `proyecto` |

| Lista | Campos de cada partida |
|---|---|
| `categorias_mensuales` | `nombre`, `monto_mensual`, `meses_activos`, `obligatorio` |
| `pagos_semestrales` | `nombre`, `monto_por_pago`, `meses_pago_anual`, `cantidad_pagos_carrera` |
| `pagos_anuales` | `nombre`, `monto`, `meses_pago_anual`, `cantidad` (10 si falta) |
| `pagos_unicos` o `pagos_extraordinarios` | `nombre`, `monto`, `mes_pago`, `anio_pago` |
| `pagos_unicos_reembolsables` | Igual, más `reembolsable: true` |
| `pagos_anuales_opcionales` | Solo entran los que tengan `"incluir": true` |
| `ingresos_mensuales` | `nombre`, `monto_mensual` |

Los montos van sin comillas ni separador de miles (`562576`, `12.99`).

## Actualizar y años siguientes

El proyecto se identifica por `proyecto` + `anio_inicio` (o por `id`, si se incluye). Volver a importar el
mismo lo reemplaza. Para el año siguiente, cambie `anio_inicio`: se crea otro proyecto y el anterior se conserva.

## Estimar desde el historial

En **Presupuesto 2027** elija una categoría (y, si quiere, un texto de la descripción) y use **Crear estimado**.
Calcula el promedio mensual de la base histórica elegida más el ajuste. El resultado se puede descargar como JSON.

Revise el aviso de doble conteo: si una categoría está en un proyecto, reste ese monto de «Gastos de todos los meses».

## Acuerdo anual

«Gastos de todos los meses» muestra, por categoría, el promedio histórico, el día a día, los proyectos y el cambio. Si una partida no trae `categoria`, usa el tipo del proyecto.
En «Acuerdo familiar» se escriben los compromisos y se imprime o descarga el informe.

## Categorías

En **Contabilidad → Ajustes → Categorías** se crean, fusionan y eliminan. Al fusionar pasan los movimientos, los montos del plan y las palabras clave;
los proyectos y archivos con el nombre anterior se leen con el nuevo (`alias_categorias` en `config/ajustes`).

## Comparación con la contabilidad

Se ve cuando el presupuesto del año está guardado. El Resumen compara por categoría. En Presupuesto 2027,
**Asignar gastos** vincula movimientos a una partida para seguir cuánto se ha pagado.

## Pedirle el archivo a un asistente de IA

> Genera solo un JSON válido con el formato de este documento (pégalo aquí) para: [describa los gastos, montos y meses].
> No inventes montos: si falta un dato, pregúntame.

## Límite actual

La pestaña de presupuesto es la de 2027. Los presupuestos de otros años se guardan y se ven en Proyectos,
pero todavía no se comparan en una pestaña anual propia.
