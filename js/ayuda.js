// ayuda.js — pestaña Ayuda: guía de uso para todos los roles y para la maqueta.
// Contenido fijo, sin datos de ninguna familia. Si cambia una pantalla, actualiza el texto aquí.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FaminanzasAyuda = api;
  if (root.document) root.document.addEventListener("click", function (e) {
    const b = e.target.closest && e.target.closest("[data-ay]");
    if (!b) return;
    // El hash de la app elige la pestaña, por eso el índice desplaza sin usar enlaces #.
    const destino = root.document.querySelector('[data-ay-sec="' + b.dataset.ay + '"]');
    if (destino) destino.scrollIntoView({ block: "start" });
  });
})(typeof self !== "undefined" ? self : this, function () {
  const MAQUETA = `<div class="ay-alerta"><p><b>Estás en la maqueta.</b> Puedes probar sin riesgo: los datos son ficticios y nada se guarda.</p>
<p>Para practicar, ve a <a href="#contabilidad">Contabilidad</a> y usa <span class="ay-k">Registrar un movimiento</span>: por ejemplo «Feria del agricultor», monto 18500 en colones, categoría y quién, y toca <span class="ay-k">Registrar</span>. La pantalla de una familia real tiene además las pestañas que se explican abajo.</p></div>`;

  const GUIA = `<p>Guía para revisar y registrar los movimientos de la familia. Los nombres y montos de los ejemplos son ficticios.</p>
<div class="ay-idx"><button type="button" class="chip" data-ay="entrar">Entrar</button><button type="button" class="chip" data-ay="roles">Permisos</button><button type="button" class="chip" data-ay="revisar">Revisar</button><button type="button" class="chip" data-ay="incluir">Incluir</button><button type="button" class="chip" data-ay="corregir">Corregir</button><button type="button" class="chip" data-ay="rutina">Rutina del mes</button><button type="button" class="chip" data-ay="otros">Otras secciones</button></div>

<h2 data-ay-sec="entrar">1. Entrar</h2>
<ol>
<li>Abre Faminanzas y toca <span class="ay-k">Entrar con Google</span>.</li>
<li>Si un administrador te invitó, verás la invitación con su nombre. Acéptala. No llega ningún correo de aviso, así que pídele que te cuente cuando la cree.</li>
<li>Si perteneces a varias familias, elige la correcta en <span class="ay-k">Familia activa</span>.</li>
<li>Elige ver los montos en <span class="ay-k">₡ Colones</span> o <span class="ay-k">US$ Dólares</span>.</li>
</ol>
<div class="ay-alerta"><p><b>¿Ves «Maqueta»?</b> Son datos inventados y nada de lo que escribas se guarda. Toca <span class="ay-k">Volver a mi familia</span>, o confirma que entraste con la cuenta de Google invitada.</p></div>

<h2 data-ay-sec="roles">2. Qué puede hacer cada quien</h2>
<div class="card"><div class="scroll"><table class="tbl">
<tr><th></th><th>Administrador</th><th>Editor</th><th>Lector</th></tr>
<tr><td>Tablero del mes</td><td>Sí</td><td>Sí</td><td>Sí</td></tr>
<tr><td>Ver Contabilidad</td><td>Sí</td><td>Sí</td><td>No</td></tr>
<tr><td>Registrar o cambiar datos</td><td>Sí</td><td>No</td><td>No</td></tr>
<tr><td>Administrar integrantes</td><td>Sí</td><td>No</td><td>No</td></tr>
</table></div>
<p><b>Solo un administrador puede incluir movimientos</b>, aunque tu rol diga «Editor». Si no lo eres, envía el dato a quien administra, por ejemplo: «25 dic, farmacia, ₡12 500, lo pagó Andrea, Salud».</p></div>

<h2 data-ay-sec="revisar">3. Revisar movimientos</h2>
<p>El <span class="ay-k">Tablero</span> muestra ingresos, gastos y balance del mes. Para el detalle entra a <span class="ay-k">Contabilidad</span> (administradores y editores).</p>
<div class="card"><div class="scroll"><table class="tbl">
<tr><th>Quiero saber</th><th>Voy a</th></tr>
<tr><td>Cómo cerró el mes</td><td><b>Resumen</b>, y elijo el mes</td></tr>
<tr><td>En qué se gastó y quién</td><td><b>Movimientos</b></td></tr>
<tr><td>Cuánto cobra un comercio y si subió</td><td><b>Proveedor</b></td></tr>
<tr><td>Si vamos dentro del plan anual</td><td><b>Presupuesto 2027</b></td></tr>
</table></div></div>

<div class="card"><h3>Ejemplo: ¿cuánto gastó Luis en supermercado en noviembre?</h3>
<ol><li>Contabilidad → <span class="ay-k">Movimientos</span>.</li><li>Mes: Nov 2026. Persona: Luis. Categoría: Supermercado.</li><li>Mira el pie de la tabla: cantidad de movimientos y total.</li></ol>
<p>Para buscar un comercio en cualquier fecha, escribe su nombre en <b>Buscar</b> y marca <span class="ay-k">Todos los meses</span>.</p></div>

<div class="card"><h3>Ejemplo: ¿ha subido el recibo de la luz?</h3>
<ol><li>Contabilidad → <span class="ay-k">Proveedor</span>.</li><li>Toca uno de los comercios frecuentes o escribe parte del nombre tal como aparece en tus movimientos, por ejemplo «cnfl».</li><li>Revisa <b>Tendencia 3 contra 3</b>: ▲ rojo es que subió y ▼ verde que bajó. Aparece cuando hay al menos 4 meses con cobro.</li></ol>
<p>Con <span class="ay-k">Descargar CSV</span> te llevas el detalle.</p></div>

<div class="card"><h3>Cómo leer los colores del presupuesto</h3>
<p>En el Resumen, una barra amarilla indica que ya va el 90 % del tope y una roja que se pasó. El balance es ingresos menos gastos del mes.</p></div>

<h2 data-ay-sec="incluir">4. Incluir movimientos <span class="sub">(administradores)</span></h2>
<p>Todo se hace en Contabilidad. Escoge según lo que tengas:</p>
<div class="card"><div class="scroll"><table class="tbl">
<tr><th>Tengo</th><th>Uso</th></tr>
<tr><td>Estado de cuenta de tarjeta BAC en PDF</td><td>Cargar → PDF</td></tr>
<tr><td>Un pago en efectivo, SINPE o transferencia</td><td>Cargar → Registrar un gasto</td></tr>
<tr><td>Muchos movimientos en una hoja de cálculo</td><td>Cargar → CSV</td></tr>
<tr><td>Salario, alquiler u otro ingreso</td><td>Ingresos y ahorros</td></tr>
</table></div></div>
<div class="ay-alerta"><p><b>No registres dos veces la misma compra.</b> Si pagaste con la tarjeta BAC, espera el PDF. Si la anotas a mano y luego subes el estado, se suma dos veces.</p></div>

<div class="card"><h3>A. Estado de cuenta en PDF</h3>
<ol><li>Arrastra el PDF o toca <span class="ay-k">Elegir PDF</span>.</li>
<li>Revisa la lista. Corrige <b>persona</b> y <b>categoría</b>, y desmarca lo que no quieras incluir.</li>
<li>Compara la cantidad y los montos con tu estado, sobre todo si dice «líneas no reconocidas».</li>
<li>Toca <span class="ay-k">Guardar transacciones</span>.</li></ol>
<p>Solo se guardan las transacciones, no el archivo. Subir otra vez el mismo PDF actualiza las filas sin duplicarlas. Desmarcar una fila ya guardada no la borra.</p></div>

<div class="card"><h3>B. Un gasto a mano</h3>
<p class="ay-ej">Ejemplo: mensualidad del colegio pagada por transferencia</p>
<dl><dt>Fecha</dt><dd>05/12/2026</dd><dt>Persona</dt><dd>Luis</dd><dt>Descripción</dt><dd>Mensualidad colegio diciembre</dd><dt>Categoría</dt><dd>Educación</dd><dt>Monto</dt><dd>195000</dd><dt>Moneda</dt><dd>₡ Colones</dd></dl>
<p>Toca <span class="ay-k">Agregar gasto</span>. Elige el nombre de la lista para no crear «Luis» y «Luis M.» como personas distintas.</p>
<p>Antes de guardar, revisa la fecha: después de las 6 p. m. puede venir puesta la del día siguiente.</p></div>

<div class="card"><h3>C. Varios movimientos con CSV</h3>
<p>Descarga <span class="ay-k">Plantilla de gastos</span>, llénala y súbela con <span class="ay-k">Subir gastos</span>.</p>
<pre>fecha,persona,descripcion,categoria,moneda,monto
03/12/2026,Andrea,Feria del agricultor,Supermercado,CRC,18500
10/12/2026,Luis,Veterinaria,Otros,CRC,32000
15/12/2026,Andrea,Curso en línea,Educación,USD,12.99</pre>
<div class="ay-alerta"><p><b>Escribe los montos sin separador de miles y con punto para decimales.</b> <code>195000</code> y <code>1500.50</code> están bien. <code>1.150.000</code> se guarda como 1,15 y <code>1500,50</code> como 150 050.</p>
<p><b>Llena siempre la columna moneda.</b> Si queda vacía, se toma como dólares.</p></div>
<ul><li>Las fechas van día/mes/año o año-mes-día.</li><li>Si dejas la categoría vacía, queda en «Otros».</li><li>Revisa la vista previa. Las filas con error no se guardan.</li><li>Subir el mismo archivo dos veces sí duplica los movimientos.</li></ul></div>

<div class="card"><h3>D. Ingresos</h3>
<p>En <span class="ay-k">Ingresos y ahorros</span>:</p>
<div class="scroll"><table class="tbl">
<tr><th>Persona</th><th>Fuente</th><th>Monto</th><th>Tipo</th></tr>
<tr><td>Luis</td><td>Salario</td><td>₡1 150 000</td><td>Mensual</td></tr>
<tr><td>Andrea</td><td>Venta de pasteles</td><td>₡85 000</td><td>Esporádico, con fecha</td></tr>
</table></div>
<p>Un ingreso <b>mensual</b> se registra una sola vez y se cuenta en todos los meses desde la fecha de corte («Analizar ingresos desde»). No lo vuelvas a agregar cada mes.</p>
<p>Si cambia el salario, consulta antes de borrar el anterior: al borrarlo desaparece también de los meses pasados.</p></div>

<div class="card"><h3>E. Ahorros</h3>
<p>Son gastos que la familia evita o dinero que aparta, y suman al aporte de cada persona.</p>
<p class="ay-ej">Ejemplo: llevar almuerzo</p>
<p>Andrea, ₡2 500, 5 veces cada <b>semana</b> = ₡50 000 al mes (la app cuenta 4 semanas).</p></div>

<h2 data-ay-sec="corregir">5. Corregir un error</h2>
<div class="card"><div class="scroll"><table class="tbl">
<tr><th>Error</th><th>Qué hacer</th></tr>
<tr><td>Categoría equivocada</td><td>En Movimientos, cámbiala en la misma fila. La app la recuerda para los próximos PDF del mismo comercio.</td></tr>
<tr><td>Fecha, monto o persona en un gasto manual o de CSV</td><td>Bórralo con ✕ y regístralo de nuevo.</td></tr>
<tr><td>Persona equivocada en un PDF</td><td>Sube otra vez el PDF y corrígela en la revisión. Repasa también las demás filas, porque todas se reemplazan.</td></tr>
<tr><td>Fila de PDF que no debía entrar</td><td>No se puede borrar desde la pantalla. Desmárcala antes de guardar.</td></tr>
<tr><td>Ingreso o ahorro equivocado</td><td>Bórralo con ✕ y vuelve a agregarlo.</td></tr>
</table></div></div>

<h2 data-ay-sec="rutina">6. Rutina del mes</h2>
<div class="card"><ol>
<li>Cada semana: anotar lo pagado fuera de la tarjeta.</li>
<li>Al llegar el estado de cuenta: subir el PDF.</li>
<li>Confirmar los ingresos esporádicos del mes.</li>
<li>En Movimientos, filtrar «Otros» y clasificar.</li>
<li>Mirar el Resumen y acordar qué ajustar.</li>
</ol></div>
<div class="card"><h3>Preparación inicial (una sola vez)</h3>
<p>En <span class="ay-k">Ajustes</span>, el administrador define:</p>
<ul><li>Tarjetas, una por línea, como <code>1234 = Andrea</code>.</li><li>Categorías y palabras clave, como <code>Salud: farmacia, clinica</code>.</li><li>El tipo de cambio.</li></ul>
<p>Los montos se guardan en dólares. Por eso un monto en colones puede verse con unos pocos colones de diferencia, y si cambias el tipo de cambio se ajusta también lo ya registrado.</p></div>

<h2 data-ay-sec="otros">7. Otras secciones</h2>
<div class="card"><ul>
<li><b>Objetivos, Proyectos, Tareas, Inversiones, Activos y pasivos, Clientes, Personas:</b> todos consultan; el administrador edita. En Tareas, «Mis responsabilidades» muestra lo tuyo.</li>
<li><b>Reuniones:</b> minutas. Editores y lectores las ven solo si el administrador lo activa.</li>
<li><b>Exportar resumen:</b> botón arriba de la pantalla que descarga el resumen del mes.</li>
<li><b>Familia y permisos, Asesor familiar, Facturación IA:</b> solo administradores.</li>
</ul>
<p><b>Invitar a alguien:</b> en Familia y permisos, escribe su correo de Google, elige el rol y pídele que entre.</p></div>`;

  function view(opciones) {
    return '<div class="ayuda">' + (opciones && opciones.demo ? MAQUETA : "") + GUIA + "</div>";
  }
  return { view };
});
