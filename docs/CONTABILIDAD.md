# Contabilidad (migrada de Finanzas_NZ)

Módulo dentro de Faminanzas: `js/conta/*` + pestaña **Contabilidad** (solo admin). Para miembros activos de la familia (`families/nz`), tanto el **Tablero** como **Contabilidad** muestran datos reales (`reader` ve vista corta de consulta). Los usuarios sin membresía en `nz` (o quien pulse «Ver maqueta de ejemplo») ven exclusivamente la maqueta ficticia sin leer datos reales de Firestore.

## Arquitectura
- Datos: `families/{fid}/{transacciones,ingresos,estados,presupuesto,config}`; mismos formatos que Finanzas_NZ. Nuevos: `config/ajustes`, campos `_ts` y `borrado` (borrado lógico).
- Montos siempre en USD; el selector ₡/US$ del shell solo cambia la vista. Tasa en `config/ajustes`.
- Gráficos SVG propios (`charts.js`), sin Chart.js ni Tailwind. PDF BAC: pdf.js se carga bajo demanda desde cdnjs.
- Coste gratuito: sincronización incremental (`where _ts > último`) + caché IndexedDB por familia/usuario (se borra al cerrar sesión); escrituras en lotes de 10.

## Orden de despliegue
1. Fusionar `firestore.rules.contabilidad` en las reglas publicadas (sin reglas abiertas).
2. Publicar el repo (GitHub Pages/Vercel). Probar con el admin y con un usuario sin membresía (debe ver solo la maqueta).
3. Migrar datos (simulacro primero; usa `--categorias` porque en Finanzas_NZ `config/categorias.json` es un archivo local y no suele estar en Firestore):
   `python scripts/migrar_a_familia.py --key service-account.json --familia nz --categorias ../Finanzas_NZ/config/categorias.json` y luego agregar `--aplicar`.
   Opcional: `--presupuesto ../Finanzas_NZ/config/presupuesto.json` si no existe ese mes en Firestore.
   La cuenta de servicio nunca se sube al repo (`.gitignore` la bloquea). Las colecciones antiguas no se borran.
4. En Contabilidad > Ajustes, revisar personas, tasas y categorías; “Recargar todo” si hace falta.

## Pruebas
`node --test test/conta.test.mjs` y `node test/browser.mjs` (Playwright + Firebase simulado).

## Limitaciones conocidas
- Reglas y extracción real de PDF no probadas contra Firebase/pdf.js reales (sin emulador/red en el entorno de desarrollo).
- Plan fijo a 2027; solo PDFs BAC; `upload.py --familia` no se portó.
- Ids de transacciones con montos enteros pueden diferir entre Python y JS (`7500.0` vs `7500`).
- Las demás vistas de Faminanzas (`objetivos`, `inversiones`, `activos`, `clientes`, `proyectos`, `tareas`) siguen con datos de demostración.
