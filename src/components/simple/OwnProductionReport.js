import React, { useState } from "react";
import { Button } from "antd";
import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  DownloadOutlined,
  ExperimentOutlined,
  ShopOutlined,
  SwapOutlined,
  ToolOutlined,
  WarningOutlined,
} from "@ant-design/icons";
import { EmptyState, Section, StatCard, useIsMobile } from "components/simple/SimplePage";
import { money } from "components/simple/sales";
import ProductionPayouts, { PayAllModal } from "components/simple/ProductionPayouts";

const qty = (n) => Number(Number(n || 0).toFixed(3)).toLocaleString("pt-BR");
const units = (n) => `${qty(n)} ${Number(n) === 1 ? "unidade" : "unidades"}`;

const Figure = ({ label, value, color }) => (
  <div style={{ flex: "1 1 120px", minWidth: 0 }}>
    <div style={{ fontSize: 12, color: "#78716c" }}>{label}</div>
    <div style={{ fontSize: 18, fontWeight: 650, color: color || "#1c1917", whiteSpace: "nowrap" }}>{value}</div>
  </div>
);

function ItemRows({ itens, isMobile }) {
  if (isMobile) {
    return (
      <div className="sp-list" style={{ gap: 8 }}>
        {itens.map((i) => (
          <div key={i.id} className="sp-item" style={{ padding: "10px 12px", display: "block" }}>
            <div className="sp-item-top">
              <span className="sp-item-title is-wrap">{i.descricao}</span>
              <span className="sp-item-value">{money(i.total)}</span>
            </div>
            <div className="sp-item-meta">
              <span>{qty(i.quantidade)} vendidos</span>
              <span>
                Custo: {i.custoUnitario === null ? "não cadastrado" : `${money(i.custoUnitario)} × ${qty(i.quantidade - i.semCusto)} = ${money(i.custo)}`}
              </span>
              {i.semCusto > 0 && i.custoUnitario !== null && <span style={{ color: "#dc2626" }}>{qty(i.semCusto)} sem custo</span>}
            </div>
          </div>
        ))}
      </div>
    );
  }
  const cell = { padding: "8px 10px", borderBottom: "1px solid #f5f5f4", whiteSpace: "nowrap" };
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
        <thead>
          <tr style={{ color: "#78716c", fontSize: 12, textAlign: "left" }}>
            <th style={{ ...cell, fontWeight: 500 }}>Item</th>
            <th style={{ ...cell, fontWeight: 500, textAlign: "right" }}>Vendidos</th>
            <th style={{ ...cell, fontWeight: 500, textAlign: "right" }}>Custo por unidade</th>
            <th style={{ ...cell, fontWeight: 500, textAlign: "right" }}>Custo a repassar</th>
            <th style={{ ...cell, fontWeight: 500, textAlign: "right" }}>Valor vendido</th>
          </tr>
        </thead>
        <tbody>
          {itens.map((i) => (
            <tr key={i.id}>
              <td style={{ ...cell, whiteSpace: "normal", fontWeight: 500 }}>{i.descricao}</td>
              <td style={{ ...cell, textAlign: "right" }}>{qty(i.quantidade)}</td>
              <td style={{ ...cell, textAlign: "right", color: i.custoUnitario === null ? "#dc2626" : undefined }}>
                {i.custoUnitario === null ? "Não cadastrado" : money(i.custoUnitario)}
              </td>
              <td style={{ ...cell, textAlign: "right" }}>
                {money(i.custo)}
                {i.semCusto > 0 && i.custoUnitario !== null && (
                  <div style={{ fontSize: 11, color: "#dc2626" }}>{qty(i.semCusto)} sem custo</div>
                )}
              </td>
              <td style={{ ...cell, textAlign: "right", fontWeight: 600 }}>{money(i.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Aba do faturamento só com a produção própria: vendas e custos a repassar, separados por linha. */
export default function OwnProductionReport({ summary, totalGeral, periodo, inicio, repasses, onExport }) {
  const isMobile = useIsMobile();
  const [pagarTudo, setPagarTudo] = useState(false);
  const { totals, faltaPorLinha } = repasses;
  const carregando = repasses.loading && !repasses.data;
  const payouts = <ProductionPayouts payouts={repasses} linhasDoPeriodo={summary.linhas.map((l) => l.nome)} />;

  const avisoAnterior = totals.abertoAntes > 0.004 && (
    <div className="sp-note" style={{ marginTop: 0, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", borderColor: "#fecaca", background: "#fef2f2" }}>
      <WarningOutlined style={{ color: "#dc2626", fontSize: 18 }} />
      <span style={{ flex: "1 1 240px" }}>
        <b>{money(totals.abertoAntes)}</b> de vendas antes de {inicio} ainda não foram repassados à produção.
      </span>
      <Button size="small" type="primary" danger onClick={() => setPagarTudo(true)}>
        Repassar agora
      </Button>
    </div>
  );

  const repasseCards = (
    <>
      <StatCard
        icon={<CheckCircleOutlined />}
        tone="blue"
        label="Total já repassado"
        value={carregando ? "…" : money(totals.repassado)}
        hint={`Desde o início · ${money(totals.repassadoNoPeriodo)} lançados ${periodo}`}
      />
      <StatCard
        icon={<ClockCircleOutlined />}
        tone={totals.emAberto > 0.004 ? "red" : "green"}
        label="Em aberto (falta repassar)"
        value={carregando ? "…" : money(totals.emAberto)}
        hint={totals.emAberto > 0.004 ? "Custo de tudo que vendeu menos o que já foi repassado" : "Tudo repassado"}
        action={
          totals.emAberto > 0.004 && (
            <Button type="primary" icon={<SwapOutlined />} onClick={() => setPagarTudo(true)} block>
              Repassar tudo
            </Button>
          )
        }
      />
      <PayAllModal
        open={pagarTudo}
        saldos={repasses.data?.saldos}
        onClose={() => setPagarTudo(false)}
        onSaved={() => {
          setPagarTudo(false);
          repasses.load();
        }}
      />
    </>
  );

  if (!summary.itens.length) {
    return (
      <div className="sp-stack">
        {avisoAnterior}
        <div className="sp-stats">{repasseCards}</div>
        <div className="sp-card">
          <EmptyState
            icon={<ExperimentOutlined />}
            title="Nenhuma venda de produção própria nesse período"
            text="Em Recursos, abra o produto e ligue “Feito por nós (produção própria)”, com o nome da linha e o custo para produzir. As vendas dele aparecem aqui separadas."
          />
        </div>
        {payouts}
      </div>
    );
  }

  const sobra = summary.total - summary.custo;
  const pct = totalGeral ? (summary.total / totalGeral) * 100 : 0;

  return (
    <div className="sp-stack">
      {avisoAnterior}
      <div className="sp-hero">
        <small>
          <ExperimentOutlined /> Produção própria vendida {periodo}
        </small>
        <b>{money(summary.total)}</b>
        <span>
          {pct >= 0.5 ? `${pct.toFixed(0)}% de tudo que foi vendido · ` : ""}
          {units(summary.quantidade)} em {summary.vendas} {summary.vendas === 1 ? "venda" : "vendas"}
        </span>
      </div>

      <div className="sp-stats">
        <StatCard icon={<ToolOutlined />} tone="orange" label="Custo de produção no período" value={money(summary.custo)} hint="Soma dos custos dos itens vendidos" />
        {repasseCards}
        <StatCard icon={<ShopOutlined />} tone="green" label="Fica para a loja" value={money(sobra)} hint="Vendido menos o custo" />
        {summary.itensSemCusto > 0 && (
          <StatCard
            icon={<WarningOutlined />}
            tone="red"
            label="Itens sem custo cadastrado"
            value={summary.itensSemCusto}
            hint="Cadastre o custo no produto para o repasse ficar certo"
          />
        )}
      </div>

      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <Button icon={<DownloadOutlined />} onClick={onExport} block={isMobile}>
          Baixar relatório para a produção
        </Button>
      </div>

      {summary.linhas.map((linha) => (
        <Section
          key={linha.nome}
          icon={<ExperimentOutlined />}
          title={linha.nome}
          subtitle={`${units(linha.quantidade)} · ${linha.itens.length} ${linha.itens.length === 1 ? "item" : "itens"}`}
        >
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
            <Figure label="Vendido" value={money(linha.total)} />
            <Figure label="Custo no período" value={money(linha.custo)} color="#b45309" />
            <Figure label="Fica para a loja" value={money(linha.total - linha.custo)} color={linha.total - linha.custo < 0 ? "#dc2626" : "#15803d"} />
            {faltaPorLinha[linha.nome] !== undefined && (
              <Figure
                label="Em aberto com a produção"
                value={money(Math.max(0, faltaPorLinha[linha.nome]))}
                color={faltaPorLinha[linha.nome] > 0.004 ? "#dc2626" : "#15803d"}
              />
            )}
          </div>
          <ItemRows itens={linha.itens} isMobile={isMobile} />
        </Section>
      ))}

      {payouts}
    </div>
  );
}
