# Familias, membresías y permisos

## Modelo

- `families/{familyId}` contiene el nombre visible y la trazabilidad de creación.
- `families/{familyId}/members/{uid}` contiene el acceso de cada integrante: `email`, `role`, `active` y metadatos de invitación.
- `userFamilies/{uid}/families/{familyId}` es el índice privado del usuario para descubrir sus familias. No contiene datos financieros.
- `families/{familyId}/personas/{id}` sigue siendo un catálogo de personas y contactos; no concede acceso por sí solo.

Los roles canónicos son `reader`, `editor` y `admin`. Los alias heredados se normalizan al leerlos. `reader` y `editor` conservan el comportamiento de solo lectura de la interfaz y de las reglas; `admin` puede administrar la familia y sus integrantes.

## Backend

`functions/` expone funciones callable de Firebase:

- `createFamily`: requiere autenticación y `email_verified == true`. Crea la familia, la membresía `admin` del creador y su índice en un batch.
- `inviteMember`: requiere un administrador activo. Busca una cuenta Firebase existente por correo, exige que su correo esté verificado y crea la membresía y el índice.
- `updateMember`: requiere un administrador activo. Actualiza rol o estado en la membresía y en el índice. Impide dejar a la familia sin un administrador activo.
- `renameFamily`: requiere un administrador activo y actualiza el nombre visible.

El cliente no puede escribir directamente familias, miembros o índices. Firebase Admin usa las credenciales del backend y las reglas de Firestore siguen siendo la barrera para el acceso del navegador.

## Acceso multi-familia

Al iniciar sesión, el cliente lee el índice `userFamilies/{uid}/families` y permite cambiar entre las familias activas. El nombre se obtiene del documento de la familia. Si el índice está vacío, se conserva el acceso heredado a `families/nz/members/{uid}` —o al ID definido por `window.FAMINANZAS_FAMILY_ID`— para no interrumpir instalaciones existentes.

El selector de la familia activa se guarda por usuario en `localStorage`. Al cambiar de familia se invalidan las cargas y escuchas anteriores; proyectos, contabilidad y reuniones continúan usando `user.familyId`.

Un usuario autenticado con correo verificado pero sin familias ve la maqueta y el botón **Nueva familia**. Después de crearla, el backend le asigna el rol `admin` y el cliente carga la nueva membresía.

## Reglas y despliegue

`firebase.json` apunta las Functions a `functions/` y publica `firestore.compatible.rules` para conservar el comportamiento compatible actual. `firestore.rules` contiene el modelo siguiente y también incluye las nuevas rutas, pero no debe mezclarse con una publicación compatible sin revisar los cambios de permisos históricos.

Para desplegar en un proyecto Firebase autorizado:

```bash
cd functions
npm install
cd ..
firebase deploy --only functions,firestore
```

No se ejecutó ningún despliegue desde este trabajo. Para inicializar una familia heredada, primero hacer un simulacro y luego aplicar manualmente:

```bash
python scripts/migrar_a_familia.py --key RUTA/service-account.json --familia nz --nombre "Familia Ejemplo"
python scripts/migrar_a_familia.py --key RUTA/service-account.json --familia nz --nombre "Familia Ejemplo" --aplicar
```

La cuenta de servicio nunca debe subirse al repositorio.

## Pruebas

```bash
node --test test/*.test.mjs
npm test --prefix functions
node test/access-browser.mjs
node test/family-admin-browser.mjs
```

Las pruebas de navegador requieren Playwright. Las pruebas de Functions no necesitan Firebase emulado porque usan una base de datos y un servicio de autenticación simulados.
