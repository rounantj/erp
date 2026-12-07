import React, { useContext } from "react";
import { Alert, Button, Card, Tabs } from "antd";
import { useHistory } from "react-router-dom";
import FeatureGuard from "components/FeatureGuard";
import { SubscriptionContext } from "context/SubscriptionContext";
import { getCurrentUser } from "helpers/api-integrator";
import WhatsAppPedidos from "./WhatsAppPedidos";
import WhatsAppConexao from "./WhatsAppConexao";
import WhatsAppConfiguracao from "./WhatsAppConfiguracao";

function AiQuotaAlert() {
  const { aiUsage } = useContext(SubscriptionContext);
  const history = useHistory();
  if (!aiUsage || aiUsage.limit < 0) return null;
  const nearEnd = !aiUsage.exhausted && aiUsage.remaining <= Math.max(5, aiUsage.limit * 0.1);
  if (!aiUsage.exhausted && !nearEnd) return null;
  return (
    <Alert
      type={aiUsage.exhausted ? "error" : "warning"}
      showIcon
      style={{ marginBottom: 12 }}
      message={
        aiUsage.exhausted
          ? "As conversas com IA deste mês acabaram"
          : `Restam ${aiUsage.remaining} de ${aiUsage.limit} conversas com IA este mês`
      }
      description={
        aiUsage.exhausted
          ? "A IA parou de responder novos clientes: as conversas ficam pausadas para a sua equipe responder. O WhatsApp continua funcionando."
          : "Quando acabarem, a IA para de responder e as conversas ficam para a sua equipe."
      }
      action={
        <Button size="small" onClick={() => history.push("/admin/meu-plano")}>
          Comprar mais conversas
        </Button>
      }
    />
  );
}

function WhatsApp() {
  const user = getCurrentUser();
  const isAdmin = user?.role === "admin" || (user?.email || "").toLowerCase() === "rounantj@hotmail.com";

  const items = [
    { key: "pedidos", label: "Pedidos", children: <WhatsAppPedidos /> },
    { key: "conexao", label: "Conexão", children: <WhatsAppConexao isAdmin={isAdmin} /> },
  ];
  if (isAdmin) items.push({ key: "configuracao", label: "Configuração do bot", children: <WhatsAppConfiguracao /> });

  return (
    <FeatureGuard feature="whatsapp_atendimento" messageType="block">
      <AiQuotaAlert />
      <Card bordered={false} style={{ borderRadius: 12 }}>
        <Tabs defaultActiveKey="pedidos" items={items} destroyInactiveTabPane />
      </Card>
    </FeatureGuard>
  );
}

export default WhatsApp;
