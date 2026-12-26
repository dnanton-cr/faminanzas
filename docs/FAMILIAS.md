# Familias, membresías y permisos

## Modelo

- `families/{familyId}` contiene el nombre visible y la trazabilidad de creación.
- `families/{familyId}/members/{uid}` contiene el acceso de cada integrante: `email`, `role`, `active` y metadatos de invitación.
- `userFamilies/{uid}/families/{familyId}` es el índice privado del usuario para descubrir sus familias. No contiene datos financieros.
- `families/{familyId}/personas/{id}` sigue siendo un catálogo de personas y contactos; no concede acceso por sí solo.

Los roles canónicos son `reader`, `editor` y `admin`. Los alias heredados se normalizan al leerlos. `reader` y `editor` conservan el comportamiento de solo lectura de la interfaz y de las reglas; `admin` puede administrar la familia y sus integrantes.

## Altas sin Cloud Functions (plan gratuito)

Cloud Functions exige el plan Blaze, así que no se usa. El navegador escribe en Firestore (`js/family-repo.js`) y las reglas deciden:

- **Crear familia:** cualquier cuenta con correo verificado; queda como `admin`.
- **Nuevo integrante:** un admin crea `invitaciones/{familia}__{correo}`. La invitación deja de valer si quien la creó ya no es administrador. La persona entra con Google, ve quién invita y la acepta o rechaza. No se envían correos.
- **Cambiar rol o desactivar:** solo un admin, y nunca sobre su propia cuenta (así siempre queda un admin). No se borran perfiles; se desactivan.
- **Renombrar:** solo un admin.

**Editar un integrante:** el botón **Editar** llena el formulario con su correo. Si el perfil no tiene correo (creado a mano en Firebase), se completa cuando esa persona entra; requiere las reglas publicadas.

**Antes de publicar:** los administradores deben tener `role: "admin"` exacto en `families/{fid}/members/{uid}`.

**Familia `nz`:** desactivar a alguien no le quita el acceso a las colecciones antiguas de Finanzas_NZ; hay que borrar también `usuarios/{correo}`.

**Cuota y costos:** Spark incluye 50 000 lecturas y 20 000 escrituras de Firestore al día. Cualquier cuenta de Google puede crear una familia, así que conviene vigilar el uso.

**Alojamiento:** Vercel Hobby es solo para uso personal o no comercial, y GitHub Pages no admite software como servicio. Para cobrar a familias habría que cambiar de plan o de alojamiento.

## Acceso multi-familia

Al iniciar sesión, el cliente lee el índice `userFamilies/{uid}/families` y permite cambiar entre las familias activas. El nombre se obtiene del documento de la familia. Si el índice está vacío, se conserva el acceso heredado a `families/nz/members/{uid}` —o al ID definido por `window.FAMINANZAS_FAMILY_ID`— para no interrumpir instalaciones existentes.

El selector de la familia activa se guarda por usuario en `localStorage`. Al cambiar de familia se invalidan las cargas y escuchas anteriores; proyectos, contabilidad y reuniones continúan usando `user.familyId`.

Un usuario autenticado con correo verificado pero sin familias ve la maqueta y el botón **Nueva familia**. Después de crearla, recibe el rol `admin` y el cliente carga la nueva membresía.

## Reglas y despliegue

Publicar `firestore.compatible.rules` (Consola de Firebase → Firestore → Reglas, o `firebase deploy --only firestore:rules`) y luego el sitio. No hay nada más que desplegar.

**Las reglas no se han probado contra Firestore real ni su emulador.** Comprobar tras publicar:
1. Crear una familia con una segunda cuenta Google; debe quedar como administradora y no ver datos de `nz`.
2. Invitar una tercera cuenta como lector; aceptar; confirmar que no puede editar.
3. Desactivarla y confirmar que pierde el acceso.
4. Con la familia original, renombrar y confirmar que se sigue viendo al crear otra.

No se ejecutó ningún despliegue desde este trabajo. Para inicializar una familia heredada, primero hacer un simulacro y luego aplicar manualmente:

```bash
python scripts/migrar_a_familia.py --key RUTA/service-account.json --familia nz --nombre "Familia Ejemplo"
python scripts/migrar_a_familia.py --key RUTA/service-account.json --familia nz --nombre "Familia Ejemplo" --aplicar
```

La cuenta de servicio nunca debe subirse al repositorio.

## Pruebas

```bash
node --test test/*.test.mjs
node test/access-browser.mjs
node test/family-admin-browser.mjs
```

Las pruebas de navegador requieren Playwright. Las pruebas de Functions no necesitan Firebase emulado porque usan una base de datos y un servicio de autenticación simulados.

## Datos de ejemplo en familias nuevas

Al crear una familia, `js/family-examples.js` copia los datos de la maqueta (personas, proyectos,
objetivos, inversiones, activos, pasivos, clientes, tareas, reglas, movimientos, ingresos,
presupuesto del mes y una minuta). Son unos 67 documentos, dentro de la cuota gratuita.

- Se pueden editar o borrar desde cada módulo. No hay un botón para quitarlos todos.
- Los montos de contabilidad se guardan en USD a ₡510.
- Las personas de ejemplo no quedan vinculadas a ninguna cuenta real. Los presupuestos de demostración con `budget` y sus responsables ficticios tampoco se copian; se importan desde Proyectos con un miembro real.
- Las familias que ya existían (incluida `nz`) no reciben ejemplos.
- Si la carga falla a medias, la familia queda creada y la app lo avisa; no hay reintento automático.
