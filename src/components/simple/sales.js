import React from "react";
import dayjs from "dayjs";
import { dbDate, nowSaoPauloDb } from "helpers/datetime";
import "dayjs/locale/pt-br";
import {
  BankOutlined,
  CreditCardOutlined,
  QrcodeOutlined,
  WalletOutlined,
  ShoppingOutlined,
} from "@ant-design/icons";
import { apiIntegrator } from "helpers/api-integrator";

dayjs.locale("pt-br");

export const money = (value) =>
  (Number(value) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const saleTotal = (venda) => (Number(venda?.total) || 0) - (Number(venda?.desconto) || 0);

export const PAYMENTS = {
  dinheiro: { label: "Dinheiro", tone: "green", icon: <WalletOutlined /> },
  pix: { label: "Pix", tone: "blue", icon: <QrcodeOutlined /> },
  credito: { label: "Cartão de crédito", short: "Crédito", tone: "purple", icon: <CreditCardOutlined /> },
  debito: { label: "Cartão de débito", short: "Débito", tone: "orange", icon: <BankOutlined /> },
};

const normalize = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export const paymentKeys = (metodo) =>
  normalize(metodo)
    .split(/[,+/]/)
    .map((s) => s.trim())
    .filter(Boolean);

export const paymentLabel = (metodo) => {
  const keys = paymentKeys(metodo);
  if (!keys.length) return "Não informado";
  return keys.map((k) => PAYMENTS[k]?.label || k.charAt(0).toUpperCase() + k.slice(1)).join(" + ");
};

export const paymentInfo = (metodo) => {
  const keys = paymentKeys(metodo);
  if (keys.length === 1 && PAYMENTS[keys[0]]) return PAYMENTS[keys[0]];
  return { label: paymentLabel(metodo), tone: "gray", icon: <ShoppingOutlined /> };
};

/** Soma por forma de pagamento; vendas com mais de uma forma vão para "Misto". */
export const totalsByPayment = (vendas) => {
  const totals = { dinheiro: 0, pix: 0, credito: 0, debito: 0, misto: 0 };
  vendas.forEach((v) => {
    const keys = paymentKeys(v.metodoPagamento);
    const key = keys.length === 1 && totals[keys[0]] !== undefined ? keys[0] : "misto";
    totals[key] += saleTotal(v);
  });
  return totals;
};

export const isActiveSale = (v) => v.exclusionStatus !== "approved";

const itemQty = (item) => Number(item?.qtd ?? item?.quantidade ?? 1) || 0;
const itemGross = (item) => itemQty(item) * (Number(item?.valorEditado ?? item?.valor) || 0);

/**
 * Quanto saiu dos produtos de produção própria. O desconto da venda é dividido
 * entre os itens na proporção do valor de cada um.
 */
export const ownProductionSummary = (vendas) => {
  const itens = new Map();
  const linhas = new Map();
  let total = 0;
  let custo = 0;
  let vendasComProprios = 0;
  vendas.forEach((venda) => {
    const produtos = Array.isArray(venda.produtos) ? venda.produtos : [];
    const bruto = produtos.reduce((acc, item) => acc + itemGross(item), 0);
    if (!bruto) return;
    const fator = saleTotal(venda) / bruto;
    let tem = false;
    produtos.forEach((item) => {
      if (!item?.producaoPropria) return;
      tem = true;
      const valor = itemGross(item) * fator;
      const qtd = itemQty(item);
      const unitario = item.custoProducao === null || item.custoProducao === undefined ? null : Number(item.custoProducao);
      const custoItem = unitario === null ? 0 : unitario * qtd;
      const nomeLinha = item.linhaPropria || "Produção própria";
      total += valor;
      custo += custoItem;
      const key = String(item.id);
      const atual = itens.get(key) || { id: item.id, descricao: item.descricao, linha: nomeLinha, quantidade: 0, total: 0, custo: 0, semCusto: 0 };
      atual.quantidade += qtd;
      atual.total += valor;
      atual.custo += custoItem;
      if (unitario === null) atual.semCusto += qtd;
      itens.set(key, atual);
      const linha = linhas.get(nomeLinha) || { nome: nomeLinha, total: 0, custo: 0, quantidade: 0 };
      linha.total += valor;
      linha.custo += custoItem;
      linha.quantidade += qtd;
      linhas.set(nomeLinha, linha);
    });
    if (tem) vendasComProprios += 1;
  });
  const listaItens = [...itens.values()]
    .map((i) => ({ ...i, custoUnitario: i.quantidade > i.semCusto ? i.custo / (i.quantidade - i.semCusto) : null }))
    .sort((a, b) => b.total - a.total);
  return {
    total,
    custo,
    vendas: vendasComProprios,
    quantidade: listaItens.reduce((acc, i) => acc + i.quantidade, 0),
    itensSemCusto: listaItens.filter((i) => i.semCusto > 0).length,
    itens: listaItens,
    linhas: [...linhas.values()]
      .map((l) => ({ ...l, itens: listaItens.filter((i) => i.linha === l.nome) }))
      .sort((a, b) => b.total - a.total),
  };
};

export const fetchSales = async (start, end) => {
  const { data } = await apiIntegrator.get("/vendas", {
    params: { startDate: dayjs(start).toISOString(), endDate: dayjs(end).toISOString() },
  });
  return (Array.isArray(data) ? data : []).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
};

/**
 * dbWallClock: true para createdAt de venda (TIMESTAMP gravado com o relógio de
 * São Paulo e devolvido como se fosse UTC). Datas gravadas pelo Node com
 * new Date() (ex.: exclusionRequestedAt) já chegam como instante correto.
 */
export const saleWhen = (date, { dbWallClock = false } = {}) => {
  const parse = dbWallClock ? dbDate : dayjs;
  const d = parse(date);
  const now = dbWallClock ? nowSaoPauloDb() : dayjs();
  if (d.isSame(now, "day")) return `hoje às ${d.format("HH:mm")}`;
  if (d.isSame(now.subtract(1, "day"), "day")) return `ontem às ${d.format("HH:mm")}`;
  return d.format("DD/MM/YYYY [às] HH:mm");
};
