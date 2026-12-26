// planes.js — "Planes y precios": propuesta de las tres formas de usar Faminanzas.
// Es informativa: no cobra ni guarda nada. Los precios se cambian solo aquí (DATOS).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FaminanzasPlanes = api;
})(typeof self !== "undefined" ? self : this, function () {
  const DATOS = {
    implementacion: 300, // USD, una sola vez
    planes: [
      {
        nombre: "Autónomo", lema: "Sin asesoría personalizada", usd: 50, implementacion: "opcional",
        para: "Familias que quieren ordenar sus finanzas por su cuenta.",
        incluye: ["Uso completo de la aplicación", "Guía de uso y ejemplos", "Próximos pasos calculados con reglas fijas", "Soporte para problemas de la aplicación"]
      },
      {
        nombre: "Acompañado", lema: "Con asesoría personalizada", usd: 100, desde: true, implementacion: "se paga al iniciar",
        para: "Familias que quieren una persona que revise sus números y las oriente.",
        incluye: ["Todo lo de Autónomo", "Una sesión de 45 minutos al mes", "Revisión del presupuesto y los objetivos", "Acuerdos de cada sesión anotados en Reuniones"]
      },
      {
        nombre: "Acompañado con IA", lema: "Asesoría humana reforzada con IA", usd: 100, desde: true, extra: "más el consumo de IA", implementacion: "se paga al iniciar",
        para: "Familias acompañadas que deciden activar la IA.",
        incluye: ["Todo lo de Acompañado", "Informe mensual preparado con IA y revisado por la persona asesora", "Alertas de desvíos frente al presupuesto y los objetivos", "El consumo de IA se cobra aparte, según el uso"],
        nota: "Las funciones de IA todavía están en desarrollo."
      }
    ]
  };

  // money(colones) viene de la app y respeta la moneda elegida; rate = colones por dólar.
  function view(money, rate) {
    const tarjetas = DATOS.planes.map(p =>
      '<article class="card" style="display:flex;flex-direction:column;gap:10px;min-width:0">'
      + '<div><p class="eyebrow">' + p.lema + '</p><h2>' + p.nombre + '</h2></div>'
      + '<p style="margin:0">' + (p.desde ? '<span class="note">Desde </span>' : '') + '<b style="font:700 30px var(--display)">' + money(p.usd * rate) + '</b> <span class="note">al mes' + (p.extra ? ', ' + p.extra : '') + '</span></p>'
      + '<p class="note" style="margin:0">Implementación de ' + money(DATOS.implementacion * rate) + ' (una sola vez): ' + p.implementacion + '.</p>'
      + '<p style="margin:0">' + p.para + '</p>'
      + '<ul style="margin:0;padding-left:20px">' + p.incluye.map(i => '<li>' + i + '</li>').join("") + '</ul>'
      + (p.nota ? '<p class="note" style="margin:0">' + p.nota + '</p>' : '')
      + '</article>').join("");
    return '<p class="note">Propuesta preliminar: los precios y el contenido están por validar. Desde esta pantalla no se contrata ni se cobra nada.</p>'
      + '<section style="display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(100%,250px),1fr))">' + tarjetas + '</section>'
      + '<p class="note">La implementación incluye pasar las hojas de cálculo de la familia a la aplicación, configurar objetivos y presupuesto, y una capacitación. La asesoría no sustituye servicios legales, tributarios ni de inversión regulados.</p>';
  }

  return { DATOS, view };
});
