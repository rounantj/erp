import React, { useCallback, useEffect, useState } from "react";
import { AutoComplete, Button, Checkbox, DatePicker, Form, Input, InputNumber, Modal, Skeleton, Tag, notification } from "antd";
import { PlusOutlined, StopOutlined, SwapOutlined } from "@ant-design/icons";
import dayjs from "dayjs";
import { apiIntegrator as api } from "helpers/api-integrator";
import { EmptyState, Section, useIsMobile } from "components/simple/SimplePage";
import { money } from "components/simple/sales";

const errorMessage = (err, fallback) => {
  const m = err?.response?.data?.message;
  return typeof m === "string" ? m : Array.isArray(m) ? m.join(" ") : fallback;
};

const payoutsApi = {
  summary: (from, to) => api.get("/producao-propria/repasses", { params: { from, to } }).then((r) => r.data),
  create: (body) => api.post("/producao-propria/repasses", body).then((r) => r.data),
  payAll: (body) => api.post("/producao-propria/repasses/quitar", body).then((r) => r.data),
  cancel: (id, motivo) => api.post(`/producao-propria/repasses/${id}/cancelar`, { motivo }).then((r) => r.data),
};

function NewPayoutModal({ open, linhas, initial, onClose, onSaved }) {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      form.setFieldsValue({
        linha: initial?.linha || linhas[0] || "",
        valor: initial?.falta > 0 ? initial.falta : null,
        data: dayjs(),
        observacao: "",
      });
    }
  }, [open, initial, linhas, form]);

  const submit = async () => {
    const values = await form.validateFields();
    setSaving(true);
    try {
      await payoutsApi.create({
        linha: values.linha.trim(),
        valor: values.valor,
        data: values.data.format("YYYY-MM-DD"),
        observacao: values.observacao,
      });
      notification.success({ message: "Repasse registrado" });
      onSaved();
    } catch (err) {
      notification.error({ message: errorMessage(err, "Não foi possível registrar o repasse.") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} title="Registrar repasse" okText="Registrar" cancelText="Voltar" onOk={submit} onCancel={onClose} confirmLoading={saving} destroyOnClose>
      <Form form={form} layout="vertical" requiredMark={false}>
        <Form.Item name="linha" label="Linha de produção" rules={[{ required: true, whitespace: true, message: "Informe a linha" }]}>
          <AutoComplete size="large" maxLength={60} options={linhas.map((value) => ({ value }))} placeholder="Ex.: Impressão 3D" />
        </Form.Item>
        <Form.Item name="valor" label="Valor repassado" rules={[{ required: true, message: "Informe o valor" }]}>
          <InputNumber size="large" prefix="R$" min={0.01} precision={2} decimalSeparator="," inputMode="decimal" style={{ width: "100%" }} />
        </Form.Item>
        <Form.Item name="data" label="Data do repasse" rules={[{ required: true, message: "Informe a data" }]}>
          <DatePicker size="large" format="DD/MM/YYYY" style={{ width: "100%" }} disabledDate={(d) => d && d.isAfter(dayjs(), "day")} />
        </Form.Item>
        <Form.Item name="observacao" label="Observação (opcional)" style={{ marginBottom: 0 }}>
          <Input maxLength={255} placeholder="Ex.: Pix para a oficina, referente a novembro" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** Quita de uma vez o que está em aberto, uma linha por repasse. */
export function PayAllModal({ open, saldos, onClose, onSaved }) {
  const abertas = (saldos || []).filter((s) => s.falta > 0.004);
  const [marcadas, setMarcadas] = useState([]);
  const [data, setData] = useState(dayjs());
  const [observacao, setObservacao] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setMarcadas((saldos || []).filter((s) => s.falta > 0.004).map((s) => s.linha));
      setData(dayjs());
      setObservacao("");
    }
  }, [open, saldos]);

  const total = abertas.filter((s) => marcadas.includes(s.linha)).reduce((sum, s) => sum + s.falta, 0);

  const submit = async () => {
    if (!marcadas.length || !data) return;
    setSaving(true);
    try {
      const res = await payoutsApi.payAll({ linhas: marcadas, data: data.format("YYYY-MM-DD"), observacao });
      notification.success({ message: `Repasse de ${money(res.total)} registrado` });
      onSaved();
    } catch (err) {
      notification.error({ message: errorMessage(err, "Não foi possível registrar o repasse.") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Repassar tudo que está em aberto"
      okText={`Registrar ${money(total)}`}
      okButtonProps={{ disabled: !marcadas.length || !data }}
      cancelText="Voltar"
      onOk={submit}
      onCancel={onClose}
      confirmLoading={saving}
      destroyOnClose
    >
      <p style={{ color: "#78716c", marginTop: 0 }}>Cada linha marcada fica quitada e entra no histórico como um repasse.</p>
      <div style={{ border: "1px solid #e7e5e4", borderRadius: 10, marginBottom: 16 }}>
        {abertas.map((s, i) => (
          <label
            key={s.linha}
            style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderTop: i ? "1px solid #f5f5f4" : undefined, cursor: "pointer" }}
          >
            <Checkbox
              checked={marcadas.includes(s.linha)}
              onChange={(e) => setMarcadas((m) => (e.target.checked ? [...m, s.linha] : m.filter((l) => l !== s.linha)))}
            />
            <span style={{ flex: 1, fontWeight: 500 }}>{s.linha}</span>
            <span style={{ fontWeight: 650 }}>{money(s.falta)}</span>
          </label>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 12px", background: "#fafaf9", borderTop: "1px solid #e7e5e4", borderRadius: "0 0 10px 10px" }}>
          <span>Total</span>
          <b>{money(total)}</b>
        </div>
      </div>
      <Form layout="vertical" requiredMark={false}>
        <Form.Item label="Data do repasse">
          <DatePicker size="large" format="DD/MM/YYYY" value={data} onChange={setData} style={{ width: "100%" }} disabledDate={(d) => d && d.isAfter(dayjs(), "day")} />
        </Form.Item>
        <Form.Item label="Observação (opcional)" style={{ marginBottom: 0 }}>
          <Input maxLength={255} value={observacao} onChange={(e) => setObservacao(e.target.value)} placeholder="Ex.: Pix para a oficina, fechamento do mês" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

/** Saldos de repasse por linha (desde o início) e repasses registrados no período. */
export function useProductionPayouts(range) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const from = range[0].format("YYYY-MM-DD");
  const to = range[1].format("YYYY-MM-DD");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await payoutsApi.summary(from, to));
    } catch (err) {
      notification.error({ message: errorMessage(err, "Não foi possível carregar os repasses.") });
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const saldos = data?.saldos || [];
  const ativos = (data?.repasses || []).filter((r) => !r.cancelado_em);
  const totals = {
    repassado: saldos.reduce((s, l) => s + l.repassado, 0),
    emAberto: saldos.reduce((s, l) => s + Math.max(0, l.falta), 0),
    abertoAntes: saldos.reduce((s, l) => s + (l.abertoAntes || 0), 0),
    repassadoNoPeriodo: ativos.reduce((s, r) => s + Number(r.valor), 0),
  };
  const faltaPorLinha = Object.fromEntries(saldos.map((l) => [l.linha, l.falta]));

  return { data, loading, load, totals, faltaPorLinha };
}

/** Controle do que já foi pago a quem produz: saldo por linha e repasses registrados no período. */
export default function ProductionPayouts({ payouts, linhasDoPeriodo = [] }) {
  const isMobile = useIsMobile();
  const [modal, setModal] = useState(null);
  const { data, loading, load } = payouts;

  const cancel = (repasse) => {
    let motivo = "";
    Modal.confirm({
      title: `Cancelar o repasse de ${money(repasse.valor)}?`,
      content: (
        <div>
          <p style={{ marginBottom: 8 }}>
            {repasse.linha} · {dayjs(repasse.data).format("DD/MM/YYYY")}. O valor volta para o "falta repassar". O registro fica no histórico como cancelado.
          </p>
          <Input placeholder="Motivo (opcional)" maxLength={255} onChange={(e) => (motivo = e.target.value)} />
        </div>
      ),
      okText: "Cancelar repasse",
      okButtonProps: { danger: true },
      cancelText: "Voltar",
      onOk: async () => {
        try {
          await payoutsApi.cancel(repasse.id, motivo);
          notification.success({ message: "Repasse cancelado" });
          load();
        } catch (err) {
          notification.error({ message: errorMessage(err, "Não foi possível cancelar o repasse.") });
        }
      },
    });
  };

  const saldos = data?.saldos || [];
  const repasses = data?.repasses || [];
  const linhas = [...new Set([...saldos.map((s) => s.linha), ...linhasDoPeriodo])];
  const cell = { padding: "8px 10px", borderBottom: "1px solid #f5f5f4", whiteSpace: "nowrap" };

  return (
    <Section
      icon={<SwapOutlined />}
      title="Repasses à produção"
      subtitle="O que já foi pago a quem produz e o que ainda falta"
      extra={
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setModal({})}>
          Registrar repasse
        </Button>
      }
    >
      {loading && !data ? (
        <Skeleton active paragraph={{ rows: 3 }} />
      ) : (
        <>
          {saldos.length > 0 && (
            <div style={{ overflowX: "auto", marginBottom: 16 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                <thead>
                  <tr style={{ color: "#78716c", fontSize: 12, textAlign: "left" }}>
                    <th style={{ ...cell, fontWeight: 500 }}>Linha</th>
                    {!isMobile && <th style={{ ...cell, fontWeight: 500, textAlign: "right" }}>Custo de tudo que vendeu</th>}
                    <th style={{ ...cell, fontWeight: 500, textAlign: "right" }}>Já repassado</th>
                    <th style={{ ...cell, fontWeight: 500, textAlign: "right" }}>Falta repassar</th>
                    <th style={cell} />
                  </tr>
                </thead>
                <tbody>
                  {saldos.map((s) => (
                    <tr key={s.linha}>
                      <td style={{ ...cell, whiteSpace: "normal", fontWeight: 500 }}>{s.linha}</td>
                      {!isMobile && <td style={{ ...cell, textAlign: "right" }}>{money(s.custoTotal)}</td>}
                      <td style={{ ...cell, textAlign: "right" }}>{money(s.repassado)}</td>
                      <td style={{ ...cell, textAlign: "right", fontWeight: 650, color: s.falta > 0.004 ? "#b45309" : s.falta < -0.004 ? "#2563eb" : "#15803d" }}>
                        {s.falta < -0.004 ? `${money(-s.falta)} a mais` : money(Math.max(0, s.falta))}
                      </td>
                      <td style={{ ...cell, textAlign: "right" }}>
                        <Button size="small" onClick={() => setModal(s)} disabled={s.falta <= 0.004}>
                          Repassar
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ fontSize: 12, color: "#a8a29e", marginTop: 6 }}>
                O saldo considera todas as vendas desde o início, não só o período escolhido.
              </div>
            </div>
          )}

          <div style={{ fontSize: 13, fontWeight: 600, color: "#57534e", marginBottom: 8 }}>Repasses registrados no período</div>
          {repasses.length === 0 ? (
            <EmptyState icon={<SwapOutlined />} title="Nenhum repasse registrado nesse período" text="Quando pagar quem produz, registre aqui para acompanhar o que falta." />
          ) : (
            <div className="sp-list" style={{ gap: 8 }}>
              {repasses.map((r) => {
                const cancelado = !!r.cancelado_em;
                return (
                  <div key={r.id} className="sp-item" style={{ padding: "10px 12px", display: "block", opacity: cancelado ? 0.65 : 1 }}>
                    <div className="sp-item-top">
                      <span className="sp-item-title is-wrap">
                        {r.linha} {cancelado && <Tag color="red">Cancelado</Tag>}
                      </span>
                      <span className="sp-item-value" style={{ textDecoration: cancelado ? "line-through" : undefined }}>
                        {money(r.valor)}
                      </span>
                    </div>
                    <div className="sp-item-meta">
                      <span>{dayjs(r.data).format("DD/MM/YYYY")}</span>
                      {r.criado_por && <span>por {r.criado_por}</span>}
                      {r.observacao && <span>{r.observacao}</span>}
                      {cancelado && (
                        <span style={{ color: "#dc2626" }}>
                          Cancelado em {dayjs(r.cancelado_em).format("DD/MM/YYYY HH:mm")}
                          {r.cancelado_por ? ` por ${r.cancelado_por}` : ""}
                          {r.motivo_cancelamento ? `: ${r.motivo_cancelamento}` : ""}
                        </span>
                      )}
                    </div>
                    {!cancelado && (
                      <div style={{ marginTop: 6, textAlign: "right" }}>
                        <Button size="small" type="text" danger icon={<StopOutlined />} onClick={() => cancel(r)}>
                          Cancelar repasse
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <NewPayoutModal
        open={!!modal}
        linhas={linhas}
        initial={modal}
        onClose={() => setModal(null)}
        onSaved={() => {
          setModal(null);
          load();
        }}
      />
    </Section>
  );
}
