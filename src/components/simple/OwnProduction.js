import React, { useState } from "react";
import { Button } from "antd";
import { ExperimentOutlined } from "@ant-design/icons";
import { Section } from "components/simple/SimplePage";
import { money } from "components/simple/sales";

const TOP = 5;

/** Resumo do que a empresa vendeu dos produtos que ela mesma produz. Some quando não houve venda deles. */
export default function OwnProductionSection({ summary, totalGeral, periodo, color, style }) {
  const [verTodos, setVerTodos] = useState(false);
  if (!summary?.itens?.length) return null;
  const pct = totalGeral ? (summary.total / totalGeral) * 100 : 0;
  const maxLinha = Math.max(...summary.linhas.map((l) => l.total), 1);
  const itens = verTodos ? summary.itens : summary.itens.slice(0, TOP);

  return (
    <Section
      icon={<ExperimentOutlined />}
      title="Produção própria"
      subtitle={`O que vocês mesmos produzem${periodo ? ` · ${periodo}` : ""}`}
      style={color ? { "--sp-primary": color, ...style } : style}
    >
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        <b style={{ fontSize: 26, letterSpacing: "-0.02em", color: "#1c1917" }}>{money(summary.total)}</b>
        <span style={{ color: "#78716c", fontSize: 14 }}>
          {pct >= 0.5 ? `${pct.toFixed(0)}% de tudo que foi vendido · ` : ""}
          {summary.vendas} {summary.vendas === 1 ? "venda" : "vendas"}
        </span>
      </div>

      {summary.linhas.length > 1 && (
        <div className="sp-bars" style={{ marginBottom: 16 }}>
          {summary.linhas.map((l) => (
            <div className="sp-bar-row" key={l.nome} style={{ gridTemplateColumns: "minmax(80px, 140px) 1fr auto" }}>
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.nome}</span>
              <div className="sp-bar-track">
                <div className="sp-bar-fill" style={{ width: `${(l.total / maxLinha) * 100}%` }} />
              </div>
              <span className="sp-bar-value">{money(l.total)}</span>
            </div>
          ))}
        </div>
      )}

      <div style={{ fontSize: 13, fontWeight: 600, color: "#57534e", marginBottom: 8 }}>Mais vendidos</div>
      <div className="sp-list" style={{ gap: 8 }}>
        {itens.map((item, index) => (
          <div key={item.id} className="sp-item" style={{ padding: "10px 14px", alignItems: "center" }}>
            <span style={{ width: 22, color: "#a8a29e", fontWeight: 600, flexShrink: 0 }}>{index + 1}º</span>
            <div className="sp-item-main">
              <div className="sp-item-top">
                <span className="sp-item-title">{item.descricao}</span>
                <span className="sp-item-value">{money(item.total)}</span>
              </div>
              <div className="sp-item-meta">
                <span>
                  {Number(item.quantidade.toFixed(3))} {item.quantidade === 1 ? "vendido" : "vendidos"}
                </span>
                {summary.linhas.length > 1 && <span>{item.linha}</span>}
              </div>
            </div>
          </div>
        ))}
      </div>
      {summary.itens.length > TOP && (
        <Button type="link" style={{ paddingLeft: 0, marginTop: 6 }} onClick={() => setVerTodos((v) => !v)}>
          {verTodos ? "Mostrar menos" : `Ver todos os ${summary.itens.length} itens`}
        </Button>
      )}
    </Section>
  );
}
