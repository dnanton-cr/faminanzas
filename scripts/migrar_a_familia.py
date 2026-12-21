#!/usr/bin/env python3
"""Copia los datos planos de Finanzas_NZ a families/{fid}/... en el mismo proyecto Firebase.

Uso:
  pip install firebase-admin
  python scripts/migrar_a_familia.py --key RUTA/service-account.json --familia nz            # simulacro
  python scripts/migrar_a_familia.py --key RUTA/service-account.json --familia nz --aplicar  # escribe

NUNCA subas el JSON de la cuenta de servicio al repositorio. No borra las colecciones antiguas.
Los ids de documento se conservan, así que se puede repetir sin duplicar.
"""
import argparse, json, sys
from pathlib import Path
import firebase_admin
from firebase_admin import credentials, firestore, auth

COLS = ['transacciones', 'ingresos', 'estados', 'presupuesto']
CFG = ['ingresos', 'ahorros', 'plan2027']
CON_TS = {'transacciones', 'ingresos'}   # necesitan _ts para la sincronización incremental

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--key', required=True)
    ap.add_argument('--familia', default='nz')
    ap.add_argument('--categorias', help='Ruta opcional a Finanzas_NZ/config/categorias.json si config/categorias no existe en Firestore')
    ap.add_argument('--presupuesto', help='Ruta opcional a Finanzas_NZ/config/presupuesto.json para cargar si no existe ese mes en Firestore')
    ap.add_argument('--aplicar', action='store_true')
    ap.add_argument('--sin-miembros', action='store_true')
    a = ap.parse_args()

    firebase_admin.initialize_app(credentials.Certificate(a.key))
    db = firestore.client()
    base = db.collection('families').document(a.familia)
    ops = []  # (ref, data)
    presupuestos_origen = set()

    for col in COLS:
        n = 0
        for d in db.collection(col).stream():
            data = d.to_dict()
            if col in CON_TS:
                data['_ts'] = firestore.SERVER_TIMESTAMP
            if col == 'presupuesto':
                presupuestos_origen.add(d.id)
            ops.append((base.collection(col).document(d.id), data)); n += 1
        print(f'{col}: {n} documentos')

    if a.presupuesto:
        p_path = Path(a.presupuesto)
        if not p_path.exists():
            print(f'ERROR: no existe --presupuesto {p_path}', file=sys.stderr)
            return 1
        p_data = json.loads(p_path.read_text(encoding='utf-8'))
        mes = p_data.get('mes')
        if not mes:
            print('ERROR: el JSON de --presupuesto debe incluir el campo "mes" (YYYY-MM).', file=sys.stderr)
            return 1
        if mes in presupuestos_origen:
            print(f'presupuesto/{mes}: ya viene de Firestore (se conserva el de Firestore)')
        else:
            ops.append((base.collection('presupuesto').document(mes), p_data))
            print(f'presupuesto/{mes}: cargado desde {p_path}')

    for cid in CFG:
        s = db.collection('config').document(cid).get()
        if s.exists:
            ops.append((base.collection('config').document(cid), s.to_dict()))
            print(f'config/{cid}: ok')
        else:
            print(f'config/{cid}: no existe (se omite)')

    cat_data = None
    cat_fuente = None
    cat = db.collection('config').document('categorias').get()
    if cat.exists:
        cat_data = cat.to_dict()
        cat_fuente = 'Firestore config/categorias'
    elif a.categorias:
        c_path = Path(a.categorias)
        if not c_path.exists():
            print(f'ERROR: no existe --categorias {c_path}', file=sys.stderr)
            return 1
        cat_data = json.loads(c_path.read_text(encoding='utf-8'))
        cat_fuente = str(c_path)

    if cat_data:
        ops.append((base.collection('config').document('ajustes'), {
            'personas': cat_data.get('personas', {}),
            'tasa_usd_crc': cat_data.get('tasa_usd_crc', 445),
            'tasa_eur_usd': cat_data.get('tasa_eur_usd', 1.08),
            'otros_nombre': cat_data.get('otros_nombre', 'Otros'),
            'categorias': cat_data.get('categorias', []),
        }))
        print(f'config/ajustes: construido desde {cat_fuente}')
    else:
        print('AVISO: config/categorias no existe en Firestore y no se pasó --categorias; '
              'config/ajustes no se creará (usa --categorias ../Finanzas_NZ/config/categorias.json).')

    miembros = []
    if not a.sin_miembros:
        for u in db.collection('usuarios').stream():
            p = u.to_dict() or {}
            try:
                usr = auth.get_user_by_email(u.id)
            except Exception:
                print(f'miembro {u.id}: aún no ha iniciado sesión con Google (se omite)'); continue
            ref = base.collection('members').document(usr.uid)
            if ref.get().exists:
                print(f'miembro {u.id}: ya existe'); continue
            miembros.append((ref, {'role': 'admin' if p.get('rol') == 'admin' else 'reader',
                                   'active': True, 'email': u.id}))
        print(f'miembros nuevos: {len(miembros)}')

    if not a.aplicar:
        print(f'\nSIMULACRO: {len(ops)} documentos + {len(miembros)} miembros. Usa --aplicar para escribir.')
        return

    todo = ops + miembros
    for i in range(0, len(todo), 400):
        b = db.batch()
        for ref, data in todo[i:i + 400]:
            b.set(ref, data, merge=True)
        b.commit()
    print(f'Escritos {len(todo)} documentos en families/{a.familia}.')
    for col in COLS:
        o = len(list(db.collection(col).select([]).stream()))
        n = len(list(base.collection(col).select([]).stream()))
        print(f'  {col}: origen {o} / destino {n}', '' if o <= n else '  <-- REVISAR')

if __name__ == '__main__':
    sys.exit(main())
