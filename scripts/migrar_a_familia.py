#!/usr/bin/env python3
"""Copia los datos planos de Finanzas_NZ a families/{fid}/... en el mismo proyecto Firebase.

Uso:
  pip install firebase-admin
  python scripts/migrar_a_familia.py --key RUTA/service-account.json --familia nz            # simulacro
  python scripts/migrar_a_familia.py --key RUTA/service-account.json --familia nz --aplicar  # escribe

Reuniones (minutas) de Gestión: viven en OTRO proyecto Firebase (nanton-hub), colección gf_meetings.
Con la clave de ese proyecto se copian a families/{fid}/meetings (mismos ids) y se guardan los
nombres de proyecto en config/proyectos para poder mostrarlos:
  python scripts/migrar_a_familia.py --key CLAVE_FINANZASNZ.json --familia nz --reuniones-key CLAVE_NANTON_HUB.json [--aplicar]

NUNCA subas el JSON de la cuenta de servicio al repositorio. No borra las colecciones antiguas.
Los ids de documento se conservan, así que se puede repetir sin duplicar.
"""
import argparse, sys
import firebase_admin
from firebase_admin import credentials, firestore, auth

COLS = ['transacciones', 'ingresos', 'estados', 'presupuesto']
CFG = ['ingresos', 'ahorros', 'plan2027']
CON_TS = {'transacciones', 'ingresos'}   # necesitan _ts para la sincronización incremental

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--key', required=True)
    ap.add_argument('--familia', default='nz')
    ap.add_argument('--nombre', help='nombre visible de la familia')
    ap.add_argument('--aplicar', action='store_true')
    ap.add_argument('--sin-miembros', action='store_true')
    ap.add_argument('--reuniones-key', help='clave de cuenta de servicio del proyecto nanton-hub (opcional)')
    a = ap.parse_args()

    firebase_admin.initialize_app(credentials.Certificate(a.key))
    db = firestore.client()
    base = db.collection('families').document(a.familia)
    family_data = base.get().to_dict() or {}
    ops = [(base, {'name': a.nombre or family_data.get('name') or a.familia})]  # (ref, data)

    for col in COLS:
        n = 0
        for d in db.collection(col).stream():
            data = d.to_dict()
            if col in CON_TS:
                data['_ts'] = firestore.SERVER_TIMESTAMP
            ops.append((base.collection(col).document(d.id), data)); n += 1
        print(f'{col}: {n} documentos')

    for cid in CFG:
        s = db.collection('config').document(cid).get()
        if s.exists:
            ops.append((base.collection('config').document(cid), s.to_dict()))
            print(f'config/{cid}: ok')
        else:
            print(f'config/{cid}: no existe (se omite)')

    cat = db.collection('config').document('categorias').get()
    if cat.exists:
        c = cat.to_dict()
        ops.append((base.collection('config').document('ajustes'), {
            'personas': c.get('personas', {}),
            'tasa_usd_crc': c.get('tasa_usd_crc', 445),
            'tasa_eur_usd': c.get('tasa_eur_usd', 1.08),
            'otros_nombre': c.get('otros_nombre', 'Otros'),
            'categorias': c.get('categorias', []),
        }))
        print('config/ajustes: construido desde config/categorias')

    if a.reuniones_key:
        hub = firebase_admin.initialize_app(credentials.Certificate(a.reuniones_key), name='hub')
        hdb = firestore.client(hub)
        n = 0
        for d in hdb.collection('gf_meetings').stream():
            ops.append((base.collection('meetings').document(d.id), d.to_dict())); n += 1
        print(f'reuniones (gf_meetings): {n} documentos')
        proyectos = [{'id': d.id, 'title': (d.to_dict() or {}).get('title', d.id)} for d in hdb.collection('gf_projects').stream()]
        if proyectos:
            ops.append((base.collection('config').document('proyectos'), {'items': proyectos}))
        print(f'config/proyectos: {len(proyectos)} proyectos (para mostrar los nombres)')

    miembros = []
    indices = []
    if not a.sin_miembros:
        for u in db.collection('usuarios').stream():
            p = u.to_dict() or {}
            try:
                usr = auth.get_user_by_email(u.id)
            except Exception:
                print(f'miembro {u.id}: aún no ha iniciado sesión con Google (se omite)'); continue
            ref = base.collection('members').document(usr.uid)
            rol = p.get('rol', 'reader')
            role = {'admin': 'admin', 'administrador': 'admin', 'administrator': 'admin',
                    'editor': 'editor', 'lector': 'reader'}.get(rol, 'reader')
            active = True
            if ref.get().exists:
                print(f'miembro {u.id}: ya existe')
                current = ref.get().to_dict() or {}
                role = {'admin': 'admin', 'administrador': 'admin', 'administrator': 'admin',
                        'editor': 'editor', 'lector': 'reader', 'reader': 'reader'}.get(current.get('role', role), role)
                active = current.get('active', False) is True
            else:
                miembros.append((ref, {'role': role, 'active': True, 'email': u.id}))
            index_ref = db.collection('userFamilies').document(usr.uid).collection('families').document(a.familia)
            if not index_ref.get().exists:
                indices.append((index_ref, {'familyId': a.familia, 'role': role, 'active': active}))
        print(f'miembros nuevos: {len(miembros)}; índices nuevos: {len(indices)}')

    if not a.aplicar:
        print(f'\nSIMULACRO: {len(ops)} documentos + {len(miembros)} miembros + {len(indices)} índices. Usa --aplicar para escribir.')
        return

    todo = ops + miembros + indices
    for i in range(0, len(todo), 400):
        b = db.batch()
        for ref, data in todo[i:i + 400]:
            b.set(ref, data, merge=True)
        b.commit()
    print(f'Escritos {len(todo)} documentos para families/{a.familia} y userFamilies.')
    origen = {c: db.collection(c) for c in COLS}
    if a.reuniones_key:
        origen['meetings'] = hdb.collection('gf_meetings')
    for col, ref in origen.items():
        o = len(list(ref.select([]).stream()))
        n = len(list(base.collection(col).select([]).stream()))
        print(f'  {col}: origen {o} / destino {n}', '' if o <= n else '  <-- REVISAR')

if __name__ == '__main__':
    sys.exit(main())
