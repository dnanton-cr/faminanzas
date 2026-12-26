window.FaminanzasProjectExamples = {
  "koblenz": {
    "source": {
      "proyecto": "Carrera International Business - Hochschule Koblenz (Matías)",
      "aplicacion_destino": "Faminanzas",
      "version_esquema": "1.0",
      "moneda": "EUR",
      "anio_inicio": 2027,
      "duracion_meses": 36,
      "duracion_semestres": 6,
      "resumen_totales": {
        "gasto_mensual_fijo_base": 607.15,
        "alimentacion_mensual_saludable": 260.0,
        "gasto_mensual_total_con_alimentacion": 867.15,
        "anio_2027_desembolso_con_kaution": 11953.8,
        "anio_2027_costo_neto_sin_kaution": 11153.8,
        "carrera_3_anios_sin_semestre_5_extra_con_kaution": 34261.4,
        "carrera_3_anios_sin_semestre_5_extra_neto": 33461.4,
        "semestre_5_extranjero_incremental_estimado": 2200.0,
        "carrera_3_anios_con_semestre_5_extra_con_kaution": 36461.4,
        "carrera_3_anios_con_semestre_5_extra_neto": 35661.4
      },
      "categorias_mensuales": [
        {
          "id": "alquiler",
          "nombre": "Alquiler + servicios",
          "monto_mensual": 395.0,
          "dia_pago": 1,
          "obligatorio": true
        },
        {
          "id": "seguro_medico",
          "nombre": "Seguro médico",
          "monto_mensual": 141.16,
          "dia_pago": 1,
          "obligatorio": true
        },
        {
          "id": "alimentacion",
          "nombre": "Alimentación saludable (supermercado + Mensa ocasional)",
          "monto_mensual": 260.0,
          "dia_pago": 1,
          "obligatorio": true,
          "nota": "Estimado conservador en Koblenz (~€60/semana)"
        },
        {
          "id": "fitx",
          "nombre": "Gimnasio FitX",
          "monto_mensual": 29.0,
          "dia_pago": 1,
          "obligatorio": false
        },
        {
          "id": "impuesto_radio",
          "nombre": "Impuesto Radio (Rundfunkbeitrag)",
          "monto_mensual": 20.0,
          "dia_pago": 1,
          "obligatorio": true
        },
        {
          "id": "fraenk",
          "nombre": "Telefonía móvil (Fraenk)",
          "monto_mensual": 15.0,
          "dia_pago": 1,
          "obligatorio": true
        },
        {
          "id": "spotify",
          "nombre": "Spotify",
          "monto_mensual": 6.99,
          "dia_pago": 1,
          "obligatorio": false
        }
      ],
      "pagos_semestrales": [
        {
          "id": "cuota_universidad",
          "nombre": "Pago semestral universidad (Semesterbeitrag)",
          "monto_por_pago": 374.0,
          "cantidad_pagos_carrera": 6,
          "meses_pago_anual": [
            1,
            7
          ],
          "total_carrera": 2244.0,
          "nota": "Cubre el oficial de €346,80 con margen de seguridad"
        }
      ],
      "pagos_unicos_reembolsables": [
        {
          "id": "kaution",
          "nombre": "Kaution (depósito/fianza de alquiler)",
          "monto": 800.0,
          "mes_pago": 1,
          "anio_pago": 2027,
          "reembolsable": true,
          "nota": "Referencia Studierendenwerk Koblenz (€600-€800)"
        }
      ],
      "escenarios_semestre_5_extranjero": {
        "nota": "Semestre 5 obligatorio en el extranjero. Se modela el costo incremental sobre el presupuesto base de 6 meses en Koblenz. Puede ser subsidiado por el estudiante (trabajo/ahorros) o beca Erasmus+.",
        "financiado_por_familia_o_total": false,
        "subsidiado_por_estudiante_opcional": true,
        "desglose_incremental_estimado": [
          {
            "id": "sem5_vuelos",
            "nombre": "Vuelos ida y vuelta",
            "monto": 600.0
          },
          {
            "id": "sem5_seguro",
            "nombre": "Seguro de viaje / salud adicional",
            "monto": 120.0
          },
          {
            "id": "sem5_dif_vida",
            "nombre": "Diferencia de alquiler y costo de vida (6 meses)",
            "monto": 1200.0
          },
          {
            "id": "sem5_tramites",
            "nombre": "Trámites, visado y materiales",
            "monto": 280.0
          }
        ],
        "total_incremental": 2200.0
      }
    },
    "id": "koblenz-2027",
    "owner": "K",
    "ownerMemberUid": "member-matias",
    "team": [
      "K",
      "A",
      "L"
    ],
    "tipo": "Educación",
    "estado": "Planificado",
    "next": "Confirmar matrícula y calendario semestral"
  }
};
