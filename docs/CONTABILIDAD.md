# Contabilidad (migrada de Finanzas_NZ)

Módulos dentro de Faminanzas: `js/conta/*` + pestaña **Contabilidad**, y `js/project-options.js` para Objetivos, Inversiones, Activos, Pasivos, Clientes, Proyectos, Personas, Tareas y Reglas. La administración multi-familia y de permisos está documentada en `docs/FAMILIAS.md`.

Hay dos versiones de reglas: `firestore.compatible.rules` conserva los permisos actuales y solo agrega las colecciones nuevas; `firestore.rules` es el modelo siguiente y cambia permisos existentes. Para una publicación compatible debes usar `firestore.compatible.rules`.

## Acceso, maqueta y roles

- Sin sesión, con un usuario que no está en `families/{fid}/members/{uid}`, con `active != true` o si no se puede verificar la membresía, se muestra la maqueta con datos ficticios. No se cargan los datos operativos de la familia; la lectura se limita a la comprobación de la propia membresía y, para administradores, al directorio necesario para vincular personas.
- Un miembro activo entra con los datos de su familia. Los roles canónicos son `reader`, `editor` y `admin`; también se aceptan los alias heredados `lector`/`read`, `edit`, `administrador` y `administrator`. La membresía se revalida al volver desde la maqueta y se escucha en Firestore para revocar la sesión si se desactiva, borra o cambia de rol.
- En `firestore.compatible.rules`, las colecciones raíz legadas conservan el comportamiento actual: lectura con perfil legado y escritura únicamente para el administrador legado; `/usuarios/{own email}` sigue siendo legible por su propietario. `firestore.rules` es un modelo siguiente con requisitos adicionales de familia `nz` y no es compatible con ese comportamiento.
- `reader`: Tablero real, Objetivos, Inversiones, Activos y Pasivos, Clientes, Proyectos, Personas, Tareas y Reglas en solo lectura; si `config/visibilidad.reuniones_lector` está activado, también Reuniones. No ve la pestaña operativa de Contabilidad ni puede escribir.
- `editor`: Tablero y vistas de la familia en solo lectura. En Contabilidad ve las secciones de consulta, pero las pestañas de escritura (`Cargar`, `Ingresos y ahorros` y `Ajustes`) permanecen oculta; en Reuniones solo lee si `config/visibilidad.reuniones_lector` está activado. No puede escribir datos operativos ni minutas.
- `admin`: puede leer y escribir Contabilidad, Reuniones, la configuración sensible, el directorio de `members` para vincular personas y las colecciones de objetivos, inversiones, activos, pasivos, clientes, proyectos, personas, tareas y reglas. En las rutas históricas de la versión compatible, la escritura operativa exige el rol exacto `admin`; los alias se rezervan a las colecciones nuevas.
- Las vistas de `project-options.js` guardan un documento por elemento en `families/{fid}/{coleccion}/{id}`. Las colecciones son `objetivos`, `inversiones`, `activos`, `pasivos`, `clientes`, `proyectos`, `personas`, `tareas` y `reglas`. En la versión compatible, esas colecciones nuevas permiten lectura a miembros activos con rol válido y escritura a `admin`, `administrador` o `administrator`; las rutas históricas de Contabilidad y Reuniones conservan su regla de escritura para `admin` exacto. Los controles de la interfaz son una segunda barrera, no el único control de seguridad.
- La maqueta conserva los arreglos locales de `index.html` y permite explorar sus controles sin enviar datos. Si una sesión real no puede cargar Firestore, muestra un error y no recurre a esos datos ficticios.
- La familia heredada `nz` —o la definida por `window.FAMINANZAS_FAMILY_ID`— se conserva como respaldo para membresías existentes. Los usuarios autenticados con correo verificado pueden pertenecer a varias familias, cambiar entre ellas y crear familias nuevas mediante Firebase Functions; el nombre visible se guarda en `families/{fid}.name`.
- La maqueta es una capa de presentación aislada: al cambiar de cuenta o de modo se desmontan los módulos reales y se invalidan las cargas asíncronas. Las reglas de `firestore.rules` siguen siendo la barrera de seguridad; publicar solo la interfaz no basta.

## Arquitectura
- Datos operativos: `families/{fid}/{transacciones,ingresos,estados,presupuesto,config}`; mismos formatos que Finanzas_NZ. Nuevos: `config/ajustes`, campos `_ts` y `borrado` (borrado lógico).
- Datos de las vistas de la familia: `families/{fid}/{objetivos,inversiones,activos,pasivos,clientes,proyectos,personas,tareas,reglas}`; cada documento conserva su `id` de Firestore y los campos del formulario. `families/{fid}/members/{uid}` sigue siendo el registro de acceso; el directorio se lee completo solo para administradores y cada usuario lee su propia membresía. `userFamilies/{uid}/families/{fid}` es el índice privado usado para el selector multi-familia.
- Montos de Contabilidad siempre en USD; el selector ₡/US$ del shell solo cambia la vista. Tasa en `config/ajustes`. Los formularios de activos, pasivos e inversiones conservan la moneda de cada registro; los campos financieros de proyectos se capturan en CRC. Los documentos heredados sin moneda se interpretan como CRC.
- Activos y pasivos admiten `currency` (`CRC` o `USD`), `notes`, una categoría editable y, en activos, `logs` con el historial de mantenimientos. Se aceptan los campos heredados `n/cat/cost/val/bal/pay/end` y los alias de Gestión (`name/category/value/balance/payment`). Las categorías nuevas se guardan en los documentos y aparecen en las listas y en el reporte por categoría. Los totales convierten primero a CRC con la tasa `RATE` de la vista y luego aplican el selector de presentación.
- Activos y pasivos también admiten `acquisitionDate`, `location`, `assetNumber`, `barcode` y `qr`, con alias en español. En activos, `usefulLife` permite estimar la depreciación lineal sin valor residual a partir del costo y la fecha de adquisición; el valor en libros es informativo y no reemplaza el valor de mercado guardado.
- **Personas:** `families/{fid}/personas/{id}` es un catálogo independiente de `members/{uid}` (que controla acceso). Permite agregar, editar y seleccionar integrantes como responsables de objetivos, proyectos, clientes y tareas, con rol, correo, teléfono, ubicación y comentario. `memberUid` vincula opcionalmente a un miembro; `kind` distingue `member` de `external`, sin impedir personas externas. Los códigos heredados como `A`, `L`, `S` y `M` siguen siendo opciones; las personas nuevas usan su id de Firestore como valor estable. Al asignar una tarea o cliente, se deriva `memberUid` del responsable; el miembro autenticado ve **Mis responsabilidades** en Tareas. Desde un formulario, “Gestionar personas” permite agregarla y vuelve al borrador original al guardar.
- **Inversiones:** admiten `acquisitionDate`, `maturityDate`, `interestRate` (% anual neta), `currency`, `dividendos` y `notes`, con aliases heredados. La rentabilidad total es `(valor actual − costo) ÷ costo`; la anualizada usa la fecha de adquisición. El ingreso mensual estimado suma dividendos u otros ingresos con `costo × tasa neta ÷ 12`, convertido a CRC cuando corresponde. Ese aporte se incluye en la proyección de ingresos y en el gráfico del tablero; las transacciones contables reales permanecen en su módulo.
- **Clientes y contactos:** cada cliente puede vincularse a un proyecto mediante `projectId` (con alias `proj`) y tener responsable seleccionado del catálogo familiar o externo. La base de contactos incluye `email`, `phone`, `location`, `contact`, `notes` y `memorableDates` (una fecha/evento por línea), además del próximo paso y la fecha de seguimiento.
- **Objetivos dentro de proyectos:** los objetivos aceptan `projectId` (y los alias heredados `proj`, `project`, `proyecto`) y el tipo `kind`: `savings` (ahorro), `income` (ingreso mensual) o `expense` (gasto por realizar). El selector resuelve tanto ids como nombres legacy de proyectos. Las tareas también admiten `projectId`, `who` y `reminder` además de `due`.
- **Finanzas de proyectos:** los campos base `pending` (otros gastos por realizar), `saveTarget` (meta de ahorro opcional), `monthlyIncome` (ingreso mensual base) e `incomeMonths` se combinan con los objetivos vinculados. Los objetivos `expense` aportan `max(0, target - cur)` a los gastos; los `income` aportan su `pace`, o `cur` si no hay ritmo, al ingreso mensual. Si no hay meta manual: `result = ing + v1 - inv - pending` y `expectedSavings = result`; con meta manual se usa `saveTarget`. `projectedIncome = monthlyIncome * incomeMonths` y `totalExpected = expectedSavings + projectedIncome`.
- **Tablero:** la maqueta conserva su tendencia `NWF` y le agrega el aporte mensual estimado de proyectos, objetivos e inversiones. En una sesión real el gráfico es una **proyección**, no historial inventado: parte del patrimonio neto actual y aplica el ingreso mensual de proyectos e inversiones más el ritmo de los objetivos de ahorro vinculados; si ningún objetivo de ahorro aporta un ritmo, distribuye el ahorro esperado entre `incomeMonths`. La tasa de cambio usada es la de `config/ajustes` cuando está disponible.
- Gráficos SVG propios (`charts.js`), sin Chart.js ni Tailwind. PDF BAC: pdf.js se carga bajo demanda desde cdnjs.
- Coste gratuito: sincronización incremental (`where _ts > último`) + caché IndexedDB por familia/usuario (se borra al cerrar sesión); escrituras en lotes de 10.

## Orden de despliegue
1. Para una publicación compatible, publicar `firestore.compatible.rules` (conserva las reglas actuales y solo agrega las colecciones nuevas). No uses `firestore.rules` si no deseas cambiar los permisos existentes.
2. Publicar el repo (GitHub Pages/Vercel). Probar con el admin.
3. Migrar datos (simulacro primero):
   `python scripts/migrar_a_familia.py --key service-account.json --familia nz` y luego `--aplicar`.
   La cuenta de servicio nunca se sube al repo. Las colecciones antiguas no se borran.
4. En Contabilidad > Ajustes, revisar personas, tasas y categorías; “Recargar todo” si hace falta.

## Pruebas
`node --test test/*.test.mjs`, `node test/browser.mjs` y `node test/family-browser.mjs` (Playwright + Firebase simulado). La cobertura de acceso está en `node test/access-browser.mjs` y la de patrimonio en `test/patrimonio.test.mjs`.

## Limitaciones conocidas
- Reglas y extracción real de PDF no probadas contra Firebase/pdf.js reales (sin emulador/red en el entorno de desarrollo).
- Plan fijo a 2027; solo PDFs BAC; `upload.py --familia` no se portó.
- Ids de transacciones con montos enteros pueden diferir entre Python y JS (`7500.0` vs `7500`).
- Las vistas de `project-options.js` no migran automáticamente los datos ficticios de la maqueta: un administrador debe registrar los datos reales desde cada sección. Si la colección está vacía, se muestra un estado vacío, no una familia ficticia.

## Reuniones (minutas)
- Código: `js/reuniones/` (módulo basado en Gestión + el adaptador `faminanzas.js`). Datos: `families/{fid}/meetings`. Los proyectos se combinan desde `proyectos` y `config/proyectos`; las personas desde `personas` y `config/ajustes.personas`. `projectIds` conserva ids internos y también nombres o referencias de proyectos externos, que se pueden agregar libremente y buscar en las reuniones.
- En ambas versiones de reglas, solo `admin` escribe minutas y datos operativos; `editor` y `lector` son de solo lectura. En `firestore.compatible.rules`, `editor` y `lector` leen minutas **solo si la familia activa `config/visibilidad.reuniones_lector`** (apagado por defecto). El interruptor lo ve el admin y las reglas backend lo hacen cumplir. Reglas con validación de forma (`reunionValida`).
- Migrar las existentes (están en el proyecto nanton-hub, colección `gf_meetings`): ejecutar el script con `--reuniones-key CLAVE_NANTON_HUB.json` (simulacro primero).
- Pruebas: `node --test test/reuniones.test.mjs` (32) y la sección REUNIONES de `test/browser.mjs`.

## Resumen exportable (primera etapa)

El botón **Exportar resumen** del Tablero genera una instantánea manual, sin llamada a una IA ni escrituras en Firestore. Permite descargar:

- **JSON** (`resumen-familia-AAAA-MM.json`): versión estructurada con `generatedAt`, `family`, `period`, `metrics`, `accounting`, `goals`, `projects`, `tasks`, `investments`, `assets` y `liabilities`.
- **Markdown** (`resumen-familia-AAAA-MM.md`): versión legible con métricas, categorías, objetivos, proyectos y tareas pendientes.

Los importes del JSON se normalizan a **CRC** y conservan `exchangeRate`; los registros de inversiones, activos y pasivos conservan además su moneda y valores originales. No se exportan transacciones individuales, clientes, minutas, correos, teléfonos ni otros datos de contacto. El JSON está pensado como entrada futura para un agente ejecutado en un backend de confianza; esta etapa no envía datos externamente.

Las pruebas del formato están en `test/resumen-export.test.mjs` y los flujos de descarga en `test/browser.mjs` y `test/family-browser.mjs`.
