(function (root, factory) {
  const api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.FaminanzasBilling = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  const text = value => String(value == null ? "" : value).trim();
  const round = (value, digits = 6) => {
    const factor = Math.pow(10, digits);
    return Math.round((Number(value) + Number.EPSILON) * factor) / factor;
  };
  const number = (value, label) => {
    const parsed = Number(value == null || value === "" ? 0 : value);
    if (!Number.isFinite(parsed) || parsed < 0) throw new Error(label + " debe ser un número no negativo");
    return parsed;
  };
  const count = (value, label) => {
    const parsed = number(value, label);
    if (!Number.isInteger(parsed)) throw new Error(label + " debe ser un entero");
    return parsed;
  };
  const required = (value, label) => {
    const result = text(value);
    if (!result) throw new Error(label + " es requerido");
    return result;
  };
  const monthKey = (value = new Date()) => {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) throw new Error("occurredAt no es una fecha válida");
    return date.getUTCFullYear() + "-" + String(date.getUTCMonth() + 1).padStart(2, "0");
  };
  const validPeriod = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(text(value));

  function calculateCost(entry) {
    const inputTokens = count(entry.inputTokens, "inputTokens");
    const cachedInputTokens = count(entry.cachedInputTokens, "cachedInputTokens");
    if (cachedInputTokens > inputTokens) throw new Error("cachedInputTokens no puede superar inputTokens");
    const outputTokens = count(entry.outputTokens, "outputTokens");
    const workflowExecutions = count(entry.workflowExecutions, "workflowExecutions");
    const inputRate = number(entry.inputRateUsdPerMillion, "inputRateUsdPerMillion");
    const cachedInputRate = number(entry.cachedInputRateUsdPerMillion, "cachedInputRateUsdPerMillion");
    const outputRate = number(entry.outputRateUsdPerMillion, "outputRateUsdPerMillion");
    const workflowFee = number(entry.workflowExecutionFeeUsd, "workflowExecutionFeeUsd");
    const toolFees = number(entry.toolConnectorFeesUsd, "toolConnectorFeesUsd");
    const uncachedInputTokens = inputTokens - cachedInputTokens;
    const inputCost = uncachedInputTokens / 1000000 * inputRate;
    const cachedInputCost = cachedInputTokens / 1000000 * cachedInputRate;
    const outputCost = outputTokens / 1000000 * outputRate;
    const inferenceCost = inputCost + cachedInputCost + outputCost;
    const workflowCost = workflowExecutions * workflowFee;
    const total = inferenceCost + workflowCost + toolFees;
    return {
      uncachedInputTokens,
      inputCostUsd: round(inputCost),
      cachedInputCostUsd: round(cachedInputCost),
      outputCostUsd: round(outputCost),
      inferenceCostUsd: round(inferenceCost),
      workflowCostUsd: round(workflowCost),
      toolConnectorCostUsd: round(toolFees),
      totalCostUsd: round(total)
    };
  }

  function normalizeEntry(input, context) {
    const source = input || {};
    const ctx = context || {};
    const familyId = required(ctx.familyId || source.familyId, "familyId");
    if (source.familyId && text(source.familyId) !== familyId) throw new Error("familyId no coincide con la familia de la ruta");
    const occurredAt = required(source.occurredAt, "occurredAt");
    const month = monthKey(occurredAt);
    if (source.month && text(source.month) !== month) throw new Error("month no coincide con occurredAt");
    const members = Array.isArray(ctx.members) ? ctx.members : [];
    const member = ctx.member || members.find(item => text(item.uid || item.memberUid || item.id) === text(source.memberUid)) || {};
    const memberUid = required(source.memberUid || member.uid || member.memberUid || ctx.memberUid, "memberUid");
    const entry = {
      id: text(source.id),
      familyId,
      familyName: text(source.familyName || ctx.familyName || familyId),
      memberUid,
      memberName: text(source.memberName || member.displayName || member.name || member.email || memberUid),
      memberEmail: text(source.memberEmail || member.email || ""),
      memberRole: text(source.memberRole || member.role || ""),
      sessionId: required(source.sessionId, "sessionId"),
      executionId: text(source.executionId),
      occurredAt,
      month,
      provider: text(source.provider || "mistral"),
      model: required(source.model, "model"),
      inputTokens: count(source.inputTokens, "inputTokens"),
      cachedInputTokens: count(source.cachedInputTokens, "cachedInputTokens"),
      outputTokens: count(source.outputTokens, "outputTokens"),
      workflowExecutions: count(source.workflowExecutions, "workflowExecutions"),
      workflowExecutionFeeUsd: number(source.workflowExecutionFeeUsd, "workflowExecutionFeeUsd"),
      toolConnectorFeesUsd: number(source.toolConnectorFeesUsd, "toolConnectorFeesUsd"),
      inputRateUsdPerMillion: number(source.inputRateUsdPerMillion, "inputRateUsdPerMillion"),
      cachedInputRateUsdPerMillion: number(source.cachedInputRateUsdPerMillion, "cachedInputRateUsdPerMillion"),
      outputRateUsdPerMillion: number(source.outputRateUsdPerMillion, "outputRateUsdPerMillion"),
      currency: "USD",
      notes: text(source.notes),
      createdBy: text(ctx.createdBy || source.createdBy)
    };
    const calculated = calculateCost(entry);
    const hasReportedCost = source.costSource === "reported" || (!source.costSource && source.calculatedCostUsd == null && source.totalCostUsd != null && source.totalCostUsd !== "");
    const reported = hasReportedCost ? number(source.totalCostUsd, "totalCostUsd") : null;
    entry.cost = calculated;
    entry.calculatedCostUsd = calculated.totalCostUsd;
    entry.totalCostUsd = reported == null ? calculated.totalCostUsd : round(reported);
    entry.costSource = reported == null ? "calculated" : "reported";
    return entry;
  }

  function emptyRow(member) {
    return {
      memberUid: text(member.memberUid || member.uid || member.id),
      memberName: text(member.memberName || member.displayName || member.name || member.email || member.memberUid || member.uid || member.id),
      memberEmail: text(member.memberEmail || member.email),
      memberRole: text(member.memberRole || member.role),
      sessionIds: new Set(),
      entries: [],
      inputTokens: 0,
      cachedInputTokens: 0,
      outputTokens: 0,
      workflowExecutions: 0,
      inferenceCostUsd: 0,
      workflowCostUsd: 0,
      toolConnectorCostUsd: 0,
      costAdjustmentUsd: 0,
      totalCostUsd: 0
    };
  }

  function addToRow(row, entry) {
    if (entry.memberName && (!row.memberName || row.memberName === row.memberUid || row.memberName === row.memberEmail)) row.memberName = entry.memberName;
    if (entry.memberEmail && !row.memberEmail) row.memberEmail = entry.memberEmail;
    if (entry.memberRole && !row.memberRole) row.memberRole = entry.memberRole;
    row.sessionIds.add(entry.sessionId);
    row.entries.push({
      id: entry.id,
      sessionId: entry.sessionId,
      executionId: entry.executionId,
      occurredAt: entry.occurredAt,
      provider: entry.provider,
      model: entry.model,
      totalCostUsd: entry.totalCostUsd,
      costSource: entry.costSource
    });
    row.inputTokens += entry.inputTokens;
    row.cachedInputTokens += entry.cachedInputTokens;
    row.outputTokens += entry.outputTokens;
    row.workflowExecutions += entry.workflowExecutions;
    row.inferenceCostUsd += entry.cost.inferenceCostUsd;
    row.workflowCostUsd += entry.cost.workflowCostUsd;
    row.toolConnectorCostUsd += entry.cost.toolConnectorCostUsd;
    row.costAdjustmentUsd += entry.totalCostUsd - entry.calculatedCostUsd;
    row.totalCostUsd += entry.totalCostUsd;
  }

  function finishRow(row) {
    return {
      memberUid: row.memberUid,
      memberName: row.memberName,
      memberEmail: row.memberEmail,
      memberRole: row.memberRole,
      sessionCount: row.sessionIds.size,
      entryCount: row.entries.length,
      inputTokens: row.inputTokens,
      cachedInputTokens: row.cachedInputTokens,
      outputTokens: row.outputTokens,
      workflowExecutions: row.workflowExecutions,
      inferenceCostUsd: round(row.inferenceCostUsd),
      workflowCostUsd: round(row.workflowCostUsd),
      toolConnectorCostUsd: round(row.toolConnectorCostUsd),
      costAdjustmentUsd: round(row.costAdjustmentUsd),
      totalCostUsd: round(row.totalCostUsd),
      entries: row.entries
    };
  }

  function buildMonthlyBill(entries, options) {
    const opts = options || {};
    const period = text(opts.period) || monthKey(opts.now || new Date());
    if (!validPeriod(period)) throw new Error("period debe tener formato AAAA-MM");
    const familyId = required(opts.familyId, "familyId");
    const familyName = text(opts.familyName || familyId);
    const members = Array.isArray(opts.members) ? opts.members : [];
    const scoped = (Array.isArray(entries) ? entries : []).filter(entry => !entry.familyId || text(entry.familyId) === familyId);
    const normalized = scoped.map(entry => normalizeEntry(entry, { familyId, familyName, members })).filter(entry => entry.month === period);
    const rows = new Map();
    members.forEach(member => {
      const uid = text(member.uid || member.memberUid || member.id);
      if (uid && !rows.has(uid)) rows.set(uid, emptyRow(member));
    });
    normalized.forEach(entry => {
      if (!rows.has(entry.memberUid)) rows.set(entry.memberUid, emptyRow(entry));
      addToRow(rows.get(entry.memberUid), entry);
    });
    const memberRows = Array.from(rows.values()).map(finishRow);
    const sessionIds = new Set(normalized.map(entry => entry.sessionId));
    const sum = (field, digits = 6) => round(memberRows.reduce((total, row) => total + (Number(row[field]) || 0), 0), digits);
    const totals = {
      memberCount: memberRows.length,
      sessionCount: sessionIds.size,
      entryCount: normalized.length,
      inputTokens: sum("inputTokens", 0),
      cachedInputTokens: sum("cachedInputTokens", 0),
      outputTokens: sum("outputTokens", 0),
      workflowExecutions: sum("workflowExecutions", 0),
      inferenceCostUsd: sum("inferenceCostUsd"),
      workflowCostUsd: sum("workflowCostUsd"),
      toolConnectorCostUsd: sum("toolConnectorCostUsd"),
      costAdjustmentUsd: sum("costAdjustmentUsd"),
      totalCostUsd: sum("totalCostUsd")
    };
    return {
      version: 1,
      type: "ai_usage_monthly_bill",
      familyId,
      familyName,
      family: { id: familyId, name: familyName },
      period,
      currency: "USD",
      status: "draft",
      generatedAt: text(opts.generatedAt) || new Date().toISOString(),
      members: memberRows,
      totals,
      entries: normalized
    };
  }

  function money(value) {
    return "USD " + (Number(value) || 0).toFixed(6);
  }

  function billToMarkdown(bill) {
    const lines = [
      "# Facturación mensual de IA — " + bill.familyName,
      "",
      "- Familia: " + bill.familyName + " (" + bill.familyId + ")",
      "- Período: " + bill.period + " (UTC)",
      "- Estado: " + (bill.status === "reviewed" ? "Revisada" : "Borrador"),
      "- Generada: " + bill.generatedAt,
      "- Moneda: USD",
      "",
      "## Resumen por integrante",
      "",
      "| Integrante | Sesiones | Entradas | Tokens de entrada | Tokens de salida | Costo total |",
      "|---|---:|---:|---:|---:|---:|"
    ];
    if (bill.members.length) {
      bill.members.forEach(member => {
        lines.push("| " + member.memberName + " | " + member.sessionCount + " | " + member.entryCount + " | " + member.inputTokens + " | " + member.outputTokens + " | " + money(member.totalCostUsd) + " |");
      });
    } else lines.push("| Sin uso registrado | 0 | 0 | 0 | 0 | USD 0.000000 |");
    lines.push(
      "",
      "## Totales",
      "- Sesiones: " + bill.totals.sessionCount,
      "- Entradas de uso: " + bill.totals.entryCount,
      "- Inferencia de IA: " + money(bill.totals.inferenceCostUsd),
      "- Ejecuciones de workflow: " + money(bill.totals.workflowCostUsd),
      "- Herramientas/conectores: " + money(bill.totals.toolConnectorCostUsd),
      "- Ajustes por costo reportado: " + money(bill.totals.costAdjustmentUsd),
      "- **Total: " + money(bill.totals.totalCostUsd) + "**",
      "",
      "_Borrador para revisión administrativa. No representa un envío ni un cargo automático._"
    );
    return lines.join("\n");
  }

  function billFileName(bill, extension) {
    const family = text(bill.familyId || "familia").replace(/[^0-9A-Za-z_-]/g, "-");
    const period = text(bill.period || "periodo").replace(/[^0-9A-Za-z-]/g, "-");
    return "facturacion-" + family + "-" + period + "." + (extension === "md" ? "md" : "json");
  }

  return { monthKey, calculateCost, normalizeEntry, buildMonthlyBill, billToMarkdown, billFileName };
});
