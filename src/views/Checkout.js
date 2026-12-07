import React, {
  useState,
  useEffect,
  useContext,
  useMemo,
  useCallback,
} from "react";
import {
  Layout,
  notification,
  Badge,
  Button,
  Typography,
  ConfigProvider,
} from "antd";
import {
  ShoppingCartOutlined,
  AppstoreOutlined,
  ScanOutlined,
  UserOutlined,
  DollarOutlined,
  MenuOutlined,
} from "@ant-design/icons";

const { Text } = Typography;
import { findProductByCode } from "helpers/api-integrator";
import { openCaixa } from "helpers/caixa.adapter";
import { UserContext } from "context/UserContext";
import { useCompany } from "context/CompanyContext";
import { getCaixaEmAberto } from "helpers/caixa.adapter";
import { CHECKOUT_IMPORT_KEY, whatsappApi } from "views/whatsapp/whatsapp-api";
import { vendaFinaliza } from "helpers/caixa.adapter";
import { getResumoVendas } from "helpers/caixa.adapter";
import { fechaCaixa } from "helpers/caixa.adapter";
import { getSells } from "helpers/api-integrator";
import moment from "moment";
import { toSaoPauloTime } from "helpers/formatters";
import { calcularTotalItens } from "./Vendas";
import { useCupomGenerator } from "components/cupomGenerator";
import { fiscalApi } from "views/fiscal/fiscal-api";
import FiscalSaleModal from "views/fiscal/FiscalSaleModal";

// Componentes
import CheckoutHeader from "components/Checkout/CheckoutHeader";
import ProductList from "components/Checkout/ProductList";
import ShoppingCart from "components/Checkout/ShoppingCart";
import PaymentModal from "components/Checkout/PaymentModal";
import BarcodeScanner from "components/Checkout/BarcodeScanner";
import OpenCaixaModal from "components/Checkout/OpenCaixaModal";
import CloseCaixaModal from "components/Checkout/CloseCaixaModal";
import ClienteSelector from "components/Checkout/ClienteSelector";

const { Content } = Layout;

// Estilos para mobile
const mobileStyles = {
  // Altura da área visível (100dvh): com `bottom: 0` o iPhone deixava a barra de baixo atrás da barra do navegador.
  container: {
    position: "fixed",
    top: 0,
    left: 0,
    right: 0,
    width: "100%",
    height: "100dvh",
    paddingTop: "env(safe-area-inset-top)",
    maxWidth: "100vw",
    overflow: "hidden",
    background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
    display: "flex",
    flexDirection: "column",
    boxSizing: "border-box",
    zIndex: 100,
  },
  header: {
    background: "transparent",
    padding: "12px 16px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  headerTitle: {
    color: "#fff",
    fontSize: "18px",
    fontWeight: "600",
    margin: 0,
  },
  headerInfo: {
    color: "rgba(255,255,255,0.9)",
    fontSize: "12px",
  },
  content: {
    flex: 1,
    background: "#f8f9fa",
    borderTopLeftRadius: "24px",
    borderTopRightRadius: "24px",
    padding: "16px",
    paddingBottom: "calc(90px + env(safe-area-inset-bottom))",
    overflow: "auto",
    display: "flex",
    flexDirection: "column",
    maxWidth: "100vw",
    boxSizing: "border-box",
    minHeight: 0,
  },
  bottomNav: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    width: "100%",
    height: "calc(70px + env(safe-area-inset-bottom))",
    boxSizing: "border-box",
    background: "#fff",
    boxShadow: "0 -4px 20px rgba(0,0,0,0.1)",
    display: "flex",
    justifyContent: "space-around",
    alignItems: "center",
    paddingBottom: "env(safe-area-inset-bottom)",
    zIndex: 9999,
    transform: "translateZ(0)",
    WebkitTransform: "translateZ(0)",
  },
  navItem: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    padding: "8px 16px",
    borderRadius: "12px",
    transition: "all 0.2s ease",
    cursor: "pointer",
    minWidth: "60px",
  },
  navItemActive: {
    background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
    color: "#fff",
  },
  navIcon: {
    fontSize: "22px",
    marginBottom: "2px",
  },
  navLabel: {
    fontSize: "10px",
    fontWeight: "500",
  },
  floatingTotal: {
    position: "absolute",
    bottom: "calc(90px + env(safe-area-inset-bottom))",
    right: "16px",
    background: "linear-gradient(135deg, #11998e 0%, #38ef7d 100%)",
    color: "#fff",
    padding: "10px 16px",
    borderRadius: "50px",
    boxShadow: "0 4px 20px rgba(17,153,142,0.4)",
    display: "flex",
    alignItems: "center",
    gap: "8px",
    zIndex: 9998,
    fontWeight: "600",
    fontSize: "13px",
  },
};

// Função para ajustar cor (escurecer)
const adjustColor = (hex, percent) => {
  if (!hex || !hex.startsWith("#")) return hex;
  let r = parseInt(hex.slice(1, 3), 16);
  let g = parseInt(hex.slice(3, 5), 16);
  let b = parseInt(hex.slice(5, 7), 16);
  r = Math.max(0, Math.min(255, r + percent));
  g = Math.max(0, Math.min(255, g + percent));
  b = Math.max(0, Math.min(255, b + percent));
  return `#${r.toString(16).padStart(2, "0")}${g
    .toString(16)
    .padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
};

const Checkout = () => {
  const { user } = useContext(UserContext);
  const { sidebarColor, companySetup } = useCompany();
  const { gerarCupomComPreview } = useCupomGenerator(companySetup);
  const [isMobile, setIsMobile] = useState(false);

  // Cor primária da empresa
  const primaryColor = sidebarColor || "#667eea";
  const gradientColor = adjustColor(primaryColor, -30);
  const [loading, setLoading] = useState(false);
  const [venda, setVenda] = useState([]);
  const [caixa, setCaixa] = useState(null);
  const [caixaAberto, setCaixaAberto] = useState(false);
  const [resumoVendas, setResumoVendas] = useState({});
  const [horaAbertura, setHoraAbertura] = useState("");
  const [valorAbertura, setValorAbertura] = useState(0);
  const [vendas, setVendas] = useState([]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Estados para mobile
  const [activeTab, setActiveTab] = useState("produtos");

  // Estados para modais
  const [modalPagamentoVisible, setModalPagamentoVisible] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [modalAbrirCaixaVisible, setModalAbrirCaixaVisible] = useState(false);
  const [modalFecharCaixaVisible, setModalFecharCaixaVisible] = useState(false);

  // Estados para pagamento
  const [formaPagamento, setFormaPagamento] = useState([]);
  const [valoresPorForma, setValoresPorForma] = useState({});
  const [valorRecebido, setValorRecebido] = useState(0);
  const [gerarCupomState, setGerarCupomState] = useState(false);
  const [cupomCnpj, setCupomCnpj] = useState("");
  const [cupomObs, setCupomObs] = useState("");

  // Nota fiscal
  const [fiscalReady, setFiscalReady] = useState(false);
  const [fiscalDefault, setFiscalDefault] = useState(false);
  const [emitirNota, setEmitirNota] = useState(false);
  const [notaDocumento, setNotaDocumento] = useState("");
  const [notaIe, setNotaIe] = useState("");
  const [notaModelo, setNotaModelo] = useState("nfce");
  const [fiscalSale, setFiscalSale] = useState(null);

  // Estados para busca
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("todos");

  // Estados para cliente
  const [selectedCliente, setSelectedCliente] = useState(null);

  // Pedido do WhatsApp trazido para o caixa pela tela de pedidos.
  const [whatsappOrder, setWhatsappOrder] = useState(null);

  useEffect(() => {
    fiscalApi
      .getConfig()
      .then((config) => {
        const ready = !!(config.ready?.nfce || config.ready?.nfe || config.ready?.nfse);
        const byDefault = ready && !!config.settings?.emitir_automaticamente;
        setFiscalReady(ready);
        setFiscalDefault(byDefault);
        setEmitirNota(byDefault);
      })
      .catch(() => setFiscalReady(false));
  }, []);

  useEffect(() => {
    const raw = localStorage.getItem(CHECKOUT_IMPORT_KEY);
    if (!raw) return;
    localStorage.removeItem(CHECKOUT_IMPORT_KEY);
    try {
      const imported = JSON.parse(raw);
      if (!imported?.orderId || Date.now() - (imported.createdAt || 0) > 60 * 60 * 1000) return;
      setWhatsappOrder(imported);
      setVenda(imported.items || []);
      if (imported.cliente) setSelectedCliente(imported.cliente);
      notification.info({
        message: `Pedido WhatsApp nº ${imported.number}`,
        description: imported.items?.length
          ? "Itens do pedido adicionados ao carrinho. Confira e finalize a venda."
          : "O pedido não tinha itens com preço: adicione os produtos ou serviços ao carrinho.",
        duration: 6,
      });
    } catch (error) {
      console.error("Pedido do WhatsApp inválido:", error);
    }
  }, []);

  const canSellProduct = useCallback(
    (produto) => {
      const categoria = (produto?.categoria || "").toLowerCase();
      if (categoria.includes("servi")) return true;
      if (companySetup?.allowNegativeStock !== false) return true;
      return !produto?.isOutOfStock && Number(produto?.stockQuantity || 0) > 0;
    },
    [companySetup?.allowNegativeStock]
  );

  // Verificar responsividade
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 768);
      setSidebarCollapsed(window.innerWidth < 768);
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  // Verificar caixa aberto
  const caixaEmAberto = async () => {
    try {
      setLoading(true);
      const resultCx = await getCaixaEmAberto();

      // Verificar se a resposta é válida
      if (!resultCx || !resultCx.data) {
        notification.warning({
          message: "Atenção!",
          description: "Abra um caixa para começar a vender.",
        });
        return;
      }

      const caixas = Array.isArray(resultCx.data) ? resultCx.data : [];

      if (caixas.length === 0) {
        notification.warning({
          message: "Atenção!",
          description: "Abra um caixa para começar a vender.",
        });
        return;
      }

      if (caixas.length > 1) {
        notification.warning({
          message: "Atenção!",
          description: "Existe um caixa aberto de um dia anterior.",
        });
      }

      const cx = caixas[caixas.length - 1];
      if (cx) {
        setCaixa(cx);
        setCaixaAberto(true);
        setHoraAbertura(
          toSaoPauloTime(cx.createdAt).format("DD/MM/YYYY HH:mm")
        );
        setValorAbertura(cx.saldoInicial || 0);
        await getResumoCaixa(cx.id);
        await getVendas();
      }
    } catch (error) {
      console.error("Erro ao verificar caixa:", error);
      notification.error({
        message: "Erro",
        description:
          "Não foi possível verificar o caixa: " +
          (error?.message || "Erro desconhecido"),
      });
    } finally {
      setLoading(false);
    }
  };

  // Buscar resumo do caixa
  const getResumoCaixa = async (caixaID) => {
    try {
      const result = await getResumoVendas(caixaID);
      if (result.data) {
        setResumoVendas(result.data);
      }
    } catch (error) {
      console.error("Erro ao buscar resumo:", error);
    }
  };

  // Carregar vendas
  const getVendas = async () => {
    try {
      const result = await getSells();
      if (result.data) {
        setVendas(result.data);
      }
    } catch (error) {
      console.error("Erro ao carregar vendas:", error);
    }
  };

  // Carregar dados iniciais
  useEffect(() => {
    caixaEmAberto();
  }, []);

  // Calcular total da venda atual
  const totalVendaAtual = useMemo(() => {
    return calcularTotalItens(venda);
  }, [venda]);

  // Atualizar automaticamente o valor quando há apenas 1 forma de pagamento selecionada
  useEffect(() => {
    if (formaPagamento.length === 1 && totalVendaAtual > 0) {
      const formaUnica = formaPagamento[0];
      const valorAtual = valoresPorForma[formaUnica];
      
      // Só atualiza se o valor atual for diferente do total ou se não existir
      if (valorAtual !== totalVendaAtual) {
        setValoresPorForma((prev) => ({ ...prev, [formaUnica]: totalVendaAtual }));
        if (formaUnica === "dinheiro") {
          setValorRecebido(totalVendaAtual);
        }
      }
    }
  }, [formaPagamento.length, totalVendaAtual, valoresPorForma, formaPagamento]);


  // Quantidade de itens no carrinho
  const cartItemCount = useMemo(() => {
    return venda.reduce((sum, item) => sum + (item.qtd || 1), 0);
  }, [venda]);

  // Adicionar produto ao carrinho
  const adicionarProduto = (produto, qtd, { silent = false } = {}) => {
    if (!canSellProduct(produto)) {
      if (!silent) {
        notification.warning({
          message: "Sem estoque",
          description: `${produto.descricao} está com estoque 0 e não pode ser vendido.`,
          placement: isMobile ? "top" : "topRight",
        });
      }
      return;
    }

    // Atualização funcional: leituras seguidas do scanner não podem sobrescrever umas às outras.
    setVenda((atual) =>
      atual.some((item) => item.id === produto.id)
        ? atual.map((item) => (item.id === produto.id ? { ...item, qtd: item.qtd + qtd } : item))
        : [...atual, { ...produto, qtd }]
    );

    // No mobile, mostrar feedback visual
    if (isMobile && !silent) {
      notification.success({
        message: "Adicionado!",
        description: produto.descricao,
        duration: 1,
        placement: "top",
      });
    }
  };

  // Atualizar quantidade
  const updateQuantity = (id, newQty) => {
    setVenda(
      venda.map((item) => (item.id === id ? { ...item, qtd: newQty } : item))
    );
  };

  // Atualizar preço
  const updatePrice = (id, newPrice) => {
    setVenda(
      venda.map((item) =>
        item.id === id ? { ...item, valorEditado: newPrice } : item
      )
    );
  };

  // Remover item
  const removeItem = (item) => {
    setVenda(venda.filter((i) => i.id !== item.id));
  };

  // Busca por código de barras
  // Com `fromScanner`, o resultado volta para ser mostrado sobre a câmera em vez de notificação.
  const handleBarcodeSearch = async (value, { fromScanner = false } = {}) => {
    if (!value) return;

    const codigoLimpo = value.toString().trim();
    const avisar = (type, message, description) => {
      if (!fromScanner) notification[type]({ message, description, placement: isMobile ? "top" : "topRight" });
    };

    try {
      if (!fromScanner) setLoading(true);
      const result = await findProductByCode(codigoLimpo);

      if (result.success && result.data) {
        const produto = result.data;
        if (!canSellProduct(produto)) {
          avisar("warning", "Sem estoque", `${produto.descricao} está com estoque 0 e não pode ser vendido.`);
          return { ok: false, message: `Sem estoque: ${produto.descricao}` };
        }
        adicionarProduto(produto, 1, { silent: fromScanner });
        return { ok: true, message: `+1 ${produto.descricao}` };
      }
      avisar("warning", "Não encontrado", `Código "${codigoLimpo}" não cadastrado`);
      return { ok: false, message: `Não cadastrado: ${codigoLimpo}` };
    } catch (error) {
      const backendMessage =
        error?.response?.data?.message || error?.message || "Erro desconhecido";
      avisar("error", "Erro", backendMessage);
      return { ok: false, message: backendMessage };
    } finally {
      if (!fromScanner) setLoading(false);
    }
  };

  // Abrir scanner
  const handleOpenScanner = () => {
    setScannerVisible(true);
  };

  // Detectar código de barras
  const handleBarcodeDetected = (barcode) => handleBarcodeSearch(barcode, { fromScanner: true });

  // Toggle forma de pagamento
  const toggleFormaPagamento = useCallback(
    (forma) => {
      if (formaPagamento.includes(forma)) {
        // Removendo forma de pagamento
        setFormaPagamento(formaPagamento.filter((f) => f !== forma));
        const novosValores = { ...valoresPorForma };
        delete novosValores[forma];
        setValoresPorForma(novosValores);
        
        // Se após remover ficou apenas 1 forma, preencher automaticamente com o total
        const formasRestantes = formaPagamento.filter((f) => f !== forma);
        if (formasRestantes.length === 1) {
          const formaRestante = formasRestantes[0];
          setValoresPorForma({ [formaRestante]: totalVendaAtual });
          if (formaRestante === "dinheiro") {
            setValorRecebido(totalVendaAtual);
          }
        }
      } else {
        if (formaPagamento.length < 2) {
          const novasFormas = [...formaPagamento, forma];
          setFormaPagamento(novasFormas);

          // Se é a primeira forma, o useEffect vai preencher automaticamente
          // Não precisamos setar aqui, deixamos o useEffect fazer o trabalho
          if (formaPagamento.length > 0) {
            // Se é a segunda forma, calcula o valor restante
            const valorJaPreenchido = Object.values(valoresPorForma).reduce(
              (acc, val) => acc + (val || 0),
              0
            );
            const valorRestante = Math.max(
              0,
              totalVendaAtual - valorJaPreenchido
            );
            setValoresPorForma({ ...valoresPorForma, [forma]: valorRestante });
            if (forma === "dinheiro") {
              setValorRecebido(valorRestante);
            }
          }
        }
      }
    },
    [formaPagamento, valoresPorForma, totalVendaAtual]
  );

  // Alterar valor por forma de pagamento
  const handleValorPagamentoChange = useCallback(
    (forma, valor) => {
      setValoresPorForma({ ...valoresPorForma, [forma]: valor });
    },
    [valoresPorForma]
  );

  // Calcular total pago
  const totalPago = useMemo(() => {
    return Object.values(valoresPorForma).reduce(
      (sum, valor) => sum + (valor || 0),
      0
    );
  }, [valoresPorForma]);

  // Calcular troco
  const troco = useMemo(() => {
    if (!formaPagamento.includes("dinheiro")) return 0;
    const valorDinheiro = valoresPorForma["dinheiro"] || 0;
    return Math.max(0, valorRecebido - valorDinheiro);
  }, [valorRecebido, valoresPorForma, formaPagamento]);

  // Finalizar venda
  const handleFinalizarVenda = useCallback(() => {
    if (venda.length === 0) {
      notification.warning({
        message: "Carrinho vazio",
        description: "Adicione produtos antes de finalizar.",
      });
      return;
    }

    if (!caixaAberto) {
      notification.warning({
        message: "Caixa fechado",
        description: "Abra um caixa primeiro.",
      });
      return;
    }

    setModalPagamentoVisible(true);
  }, [venda.length, caixaAberto]);

  // Confirmar finalização
  const finalizarVenda = useCallback(async () => {
    try {
      setLoading(true);

      const infoPagamento = {
        formaPagamento,
        valoresPorForma,
        valorRecebido,
        troco,
      };

      const opcoesCupom = {
        gerarCupom: gerarCupomState,
        cnpj: cupomCnpj,
        observacoes: cupomObs,
      };

      const vendaSalva = await vendaFinaliza(
        venda,
        infoPagamento,
        opcoesCupom,
        caixa?.id,
        selectedCliente
      );

      if (gerarCupomState && vendaSalva.data) {
        try {
          const dadosVenda = {
            ...vendaSalva.data,
            produtos: venda.map((item) => ({
              ...item,
              quantidade: parseInt(item.qtd) || 0,
              valorUnitario: parseFloat(item.valorEditado ?? item.valor) || 0,
            })),
            valorRecebido,
            troco,
            cnpjCliente: cupomCnpj,
            observacoes: cupomObs,
          };
          await gerarCupomComPreview(dadosVenda);
        } catch (error) {
          console.error("Erro ao gerar cupom:", error);
        }
      }

      if (emitirNota && vendaSalva?.data?.id) {
        setFiscalSale({
          vendaId: vendaSalva.data.id,
          documento: notaDocumento || selectedCliente?.cpf_cnpj || "",
          nome: selectedCliente?.nome || "",
          inscricaoEstadual: notaIe,
          modelo: notaModelo,
          troco,
        });
      }

      if (whatsappOrder) {
        try {
          await whatsappApi.markSold(whatsappOrder.orderId, vendaSalva?.data?.id);
          notification.success({ message: `Pedido WhatsApp nº ${whatsappOrder.number} finalizado como entregue` });
        } catch (error) {
          notification.warning({
            message: "Venda registrada",
            description: `Não foi possível marcar o pedido WhatsApp nº ${whatsappOrder.number} como entregue. Faça isso na tela de pedidos.`,
          });
        }
        setWhatsappOrder(null);
      }

      // Limpar estados
      setVenda([]);
      setFormaPagamento([]);
      setValoresPorForma({});
      setValorRecebido(0);
      setGerarCupomState(false);
      setCupomCnpj("");
      setCupomObs("");
      setEmitirNota(fiscalDefault);
      setNotaDocumento("");
      setNotaIe("");
      setNotaModelo("nfce");
      setSelectedCliente(null);
      setModalPagamentoVisible(false);

      await getResumoCaixa(caixa.id);
      await getVendas();

      notification.success({
        message: "Venda finalizada! ✓",
        placement: isMobile ? "top" : "topRight",
      });
    } catch (error) {
      const backendMessage =
        error?.response?.data?.message || error?.message || "Erro desconhecido";
      notification.error({
        message: "Erro",
        description: backendMessage,
      });
    } finally {
      setLoading(false);
    }
  }, [
    formaPagamento,
    valoresPorForma,
    valorRecebido,
    troco,
    gerarCupomState,
    cupomCnpj,
    cupomObs,
    venda,
    caixa?.id,
    selectedCliente,
    isMobile,
    canSellProduct,
    whatsappOrder,
    emitirNota,
    notaDocumento,
    notaIe,
    notaModelo,
    fiscalDefault,
  ]);

  // Abrir caixa
  const handleOpenCaixa = useCallback(() => {
    setModalAbrirCaixaVisible(true);
  }, []);

  // Confirmar abertura de caixa
  const handleConfirmOpenCaixa = useCallback(async (valorAberturaTemp) => {
    try {
      setLoading(true);
      await openCaixa(valorAberturaTemp);
      setModalAbrirCaixaVisible(false);
      await caixaEmAberto();
      notification.success({
        message: "Caixa aberto!",
        description: `Saldo inicial: R$ ${valorAberturaTemp
          .toFixed(2)
          .replace(".", ",")}`,
      });
    } catch (error) {
      notification.error({
        message: "Erro",
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  }, []);

  // Abrir modal de fechamento de caixa
  const handleCloseCaixa = useCallback(() => {
    setModalFecharCaixaVisible(true);
  }, []);

  // Confirmar fechamento de caixa
  const handleConfirmCloseCaixa = useCallback(
    async (caixaId, saldoFinal, diferenca) => {
      try {
        setLoading(true);
        await fechaCaixa(caixaId, null, saldoFinal, diferenca);
        setCaixaAberto(false);
        setCaixa(null);
        setResumoVendas({});
        setModalFecharCaixaVisible(false);
        notification.success({ message: "Caixa fechado com sucesso!" });
      } catch (error) {
        notification.error({
          message: "Erro ao fechar caixa",
          description: error.message,
        });
      } finally {
        setLoading(false);
      }
    },
    []
  );

  // Toggle sidebar
  const handleToggleSidebar = useCallback(() => {
    setSidebarCollapsed(!sidebarCollapsed);
  }, [sidebarCollapsed]);

  // Formatar moeda
  const formatCurrency = (value) => {
    return `R$ ${(value || 0).toFixed(2).replace(".", ",")}`;
  };

  // ========== RENDER MOBILE ==========
  if (isMobile) {
    return (
      <ConfigProvider
        theme={{
          token: {
            colorPrimary: primaryColor,
            borderRadius: 12,
          },
        }}
      >
        <div
          style={{
            ...mobileStyles.container,
            background: `linear-gradient(135deg, ${primaryColor} 0%, ${gradientColor} 100%)`,
          }}
        >
          {/* Header Mobile */}
          <div style={mobileStyles.header}>
            {/* Botão Menu */}
            <div
              onClick={() => {
                const isOpen =
                  document.documentElement.classList.contains("nav-open");

                if (isOpen) {
                  // Fechar menu
                  document.documentElement.classList.remove("nav-open");
                  const existingBodyClick =
                    document.getElementById("bodyClick");
                  if (existingBodyClick) {
                    existingBodyClick.parentElement.removeChild(
                      existingBodyClick
                    );
                  }
                } else {
                  // Abrir menu
                  document.documentElement.classList.add("nav-open");

                  // Remover bodyClick existente se houver
                  const existingBodyClick =
                    document.getElementById("bodyClick");
                  if (existingBodyClick) {
                    existingBodyClick.parentElement.removeChild(
                      existingBodyClick
                    );
                  }

                  // Criar novo bodyClick
                  var node = document.createElement("div");
                  node.id = "bodyClick";
                  node.style.cssText =
                    "position:fixed;top:0;left:0;right:250px;bottom:0;z-index:9999;";
                  node.onclick = function () {
                    this.parentElement.removeChild(this);
                    document.documentElement.classList.remove("nav-open");
                  };
                  document.body.appendChild(node);
                }
              }}
              style={{
                background: "rgba(255,255,255,0.2)",
                borderRadius: "10px",
                padding: "8px 10px",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <MenuOutlined style={{ color: "#fff", fontSize: "18px" }} />
            </div>

            <div style={{ flex: 1, marginLeft: "12px" }}>
              <h1 style={mobileStyles.headerTitle}>PDV</h1>
              <Text style={mobileStyles.headerInfo}>
                {caixaAberto
                  ? `Caixa aberto • ${resumoVendas?.totalVendas || 0} vendas`
                  : "Caixa fechado"}
              </Text>
            </div>
            <div style={{ display: "flex", gap: "8px" }}>
              {!caixaAberto ? (
                <Button
                  type="primary"
                  size="small"
                  onClick={handleOpenCaixa}
                  style={{
                    background: "rgba(255,255,255,0.2)",
                    border: "none",
                    color: "#fff",
                  }}
                >
                  Abrir Caixa
                </Button>
              ) : (
                <Button
                  size="small"
                  onClick={handleCloseCaixa}
                  style={{
                    background: "rgba(255,255,255,0.2)",
                    border: "none",
                    color: "#fff",
                  }}
                >
                  Fechar
                </Button>
              )}
            </div>
          </div>

          {/* Content Area */}
          <div style={mobileStyles.content}>
            {activeTab === "produtos" && (
              <ProductList
                loading={loading}
                onAddProduct={adicionarProduto}
                onBarcodeSearch={handleBarcodeSearch}
                onOpenScanner={handleOpenScanner}
                isMobile={true}
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
                selectedCategory={selectedCategory}
                setSelectedCategory={setSelectedCategory}
              />
            )}

            {activeTab === "carrinho" && (
              <div style={{ height: "100%" }}>
                <ClienteSelector
                  selectedCliente={selectedCliente}
                  onClienteSelect={setSelectedCliente}
                  onClienteChange={(cliente) => {
                    setSelectedCliente(cliente);
                    if (cliente?.cpf_cnpj) setCupomCnpj(cliente.cpf_cnpj);
                  }}
                  isMobile={true}
                />
                <ShoppingCart
                  venda={venda}
                  removeItem={removeItem}
                  updateQuantity={updateQuantity}
                  updatePrice={updatePrice}
                  totalVendaAtual={totalVendaAtual}
                  isMobile={true}
                  onFinalizarVenda={handleFinalizarVenda}
                  loading={loading}
                  caixaAberto={caixaAberto}
                />
              </div>
            )}
          </div>

          {/* Floating Total - Mostra quando tem itens no carrinho e está na aba de produtos */}
          {cartItemCount > 0 && activeTab === "produtos" && (
            <div
              style={mobileStyles.floatingTotal}
              onClick={() => setActiveTab("carrinho")}
            >
              <ShoppingCartOutlined style={{ fontSize: "18px" }} />
              <span>{formatCurrency(totalVendaAtual)}</span>
              <Badge
                count={cartItemCount}
                size="small"
                style={{
                  backgroundColor: "#fff",
                  color: "#11998e",
                  fontWeight: "bold",
                }}
              />
            </div>
          )}

          {/* Bottom Navigation */}
          <div style={mobileStyles.bottomNav}>
            <div
              style={{
                ...mobileStyles.navItem,
                ...(activeTab === "produtos"
                  ? {
                      background: `linear-gradient(135deg, ${primaryColor} 0%, ${gradientColor} 100%)`,
                      color: "#fff",
                    }
                  : {}),
              }}
              onClick={() => setActiveTab("produtos")}
            >
              <AppstoreOutlined
                style={{
                  ...mobileStyles.navIcon,
                  color: activeTab === "produtos" ? "#fff" : "#666",
                }}
              />
              <span
                style={{
                  ...mobileStyles.navLabel,
                  color: activeTab === "produtos" ? "#fff" : "#666",
                }}
              >
                Produtos
              </span>
            </div>

            <div
              style={{
                ...mobileStyles.navItem,
                background: `linear-gradient(135deg, ${primaryColor} 0%, ${gradientColor} 100%)`,
                width: "56px",
                height: "56px",
                borderRadius: "50%",
                marginTop: "-30px",
                boxShadow: `0 4px 15px ${primaryColor}66`,
              }}
              onClick={handleOpenScanner}
            >
              <ScanOutlined style={{ fontSize: "24px", color: "#fff" }} />
            </div>

            <div
              style={{
                ...mobileStyles.navItem,
                ...(activeTab === "carrinho"
                  ? {
                      background: `linear-gradient(135deg, ${primaryColor} 0%, ${gradientColor} 100%)`,
                      color: "#fff",
                    }
                  : {}),
              }}
              onClick={() => setActiveTab("carrinho")}
            >
              <Badge count={cartItemCount} size="small" offset={[-2, 0]}>
                <ShoppingCartOutlined
                  style={{
                    ...mobileStyles.navIcon,
                    color: activeTab === "carrinho" ? "#fff" : "#666",
                  }}
                />
              </Badge>
              <span
                style={{
                  ...mobileStyles.navLabel,
                  color: activeTab === "carrinho" ? "#fff" : "#666",
                }}
              >
                Carrinho
              </span>
            </div>
          </div>

          {/* Modais */}
      <FiscalSaleModal
        open={!!fiscalSale}
        vendaId={fiscalSale?.vendaId}
        documento={fiscalSale?.documento}
        nome={fiscalSale?.nome}
        inscricaoEstadual={fiscalSale?.inscricaoEstadual}
        modelo={fiscalSale?.modelo}
        troco={fiscalSale?.troco}
        autoEmit
        onClose={() => setFiscalSale(null)}
      />
          <PaymentModal
            visible={modalPagamentoVisible}
            onCancel={() => setModalPagamentoVisible(false)}
            onConfirm={finalizarVenda}
            totalVendaAtual={totalVendaAtual}
            formaPagamento={formaPagamento}
            valoresPorForma={valoresPorForma}
            toggleFormaPagamento={toggleFormaPagamento}
            handleValorPagamentoChange={handleValorPagamentoChange}
            valorRecebido={valorRecebido}
            setValorRecebido={setValorRecebido}
            troco={troco}
            totalPago={totalPago}
            isMobile={true}
            gerarCupomState={gerarCupomState}
            setGerarCupomState={setGerarCupomState}
            cupomCnpj={cupomCnpj}
            setCupomCnpj={setCupomCnpj}
            cupomObs={cupomObs}
            setCupomObs={setCupomObs}
            fiscalReady={fiscalReady}
            emitirNota={emitirNota}
            setEmitirNota={setEmitirNota}
            notaDocumento={notaDocumento}
            setNotaDocumento={setNotaDocumento}
            clienteDocumento={selectedCliente?.cpf_cnpj}
            notaIe={notaIe}
            setNotaIe={setNotaIe}
            notaModelo={notaModelo}
            setNotaModelo={setNotaModelo}
            loading={loading}
          />

          <BarcodeScanner
            visible={scannerVisible}
            continuous
            onDetect={handleBarcodeDetected}
            onClose={() => setScannerVisible(false)}
          />

          <OpenCaixaModal
            visible={modalAbrirCaixaVisible}
            onCancel={() => setModalAbrirCaixaVisible(false)}
            onConfirm={handleConfirmOpenCaixa}
            loading={loading}
            isMobile={isMobile}
          />

          <CloseCaixaModal
            visible={modalFecharCaixaVisible}
            onCancel={() => setModalFecharCaixaVisible(false)}
            onConfirm={handleConfirmCloseCaixa}
            loading={loading}
            caixa={caixa}
            resumoVendas={resumoVendas}
            valorAbertura={valorAbertura}
          />
        </div>
      </ConfigProvider>
    );
  }

  // ========== RENDER DESKTOP ==========
  return (
    <Layout style={{ minHeight: "100vh" }}>
      <CheckoutHeader
        caixa={caixa}
        caixaAberto={caixaAberto}
        resumoVendas={resumoVendas}
        horaAbertura={horaAbertura}
        valorAbertura={valorAbertura}
        isMobile={isMobile}
        onOpenCaixa={handleOpenCaixa}
        onCloseCaixa={handleCloseCaixa}
        onToggleSidebar={handleToggleSidebar}
        user={user}
      />

      <Layout>
        <Content
          style={{
            padding: "16px",
            background: "#f5f5f5",
            height: "calc(100vh - 70px)",
            maxHeight: "calc(100vh - 70px)",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {whatsappOrder && (
            <div
              style={{
                background: "#f6ffed",
                border: "1px solid #b7eb8f",
                borderRadius: 8,
                padding: "8px 12px",
                marginBottom: 12,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <Text>
                <b>Pedido WhatsApp nº {whatsappOrder.number}</b> · {whatsappOrder.customerName || whatsappOrder.customerPhone}
                {whatsappOrder.customerNote ? ` · Recado: ${whatsappOrder.customerNote}` : ""} — ao finalizar a venda o pedido fica como entregue.
              </Text>
              <Button size="small" onClick={() => setWhatsappOrder(null)}>
                Desvincular
              </Button>
            </div>
          )}
          <div
            style={{
              flex: 1,
              display: "flex",
              gap: "12px",
              flexDirection: "row",
              minHeight: 0,
            }}
          >
            {/* Lista de Produtos */}
            <div
              style={{
                flex: 2,
                minWidth: 0,
                maxWidth: "45%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
              }}
            >
              <ProductList
                loading={loading}
                onAddProduct={adicionarProduto}
                onBarcodeSearch={handleBarcodeSearch}
                onOpenScanner={handleOpenScanner}
                isMobile={false}
                searchTerm={searchTerm}
                setSearchTerm={setSearchTerm}
                selectedCategory={selectedCategory}
                setSelectedCategory={setSelectedCategory}
              />
            </div>

            {/* Carrinho de Compras */}
            <div
              style={{
                flex: 3,
                minWidth: "450px",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
              }}
            >
              <ClienteSelector
                selectedCliente={selectedCliente}
                onClienteSelect={setSelectedCliente}
                onClienteChange={(cliente) => {
                  setSelectedCliente(cliente);
                  if (cliente?.cpf_cnpj) setCupomCnpj(cliente.cpf_cnpj);
                }}
                isMobile={false}
              />
              <ShoppingCart
                venda={venda}
                removeItem={removeItem}
                updateQuantity={updateQuantity}
                updatePrice={updatePrice}
                totalVendaAtual={totalVendaAtual}
                isMobile={false}
                onFinalizarVenda={handleFinalizarVenda}
                loading={loading}
                caixaAberto={caixaAberto}
              />
            </div>
          </div>
        </Content>
      </Layout>

      {/* Modais */}
      <FiscalSaleModal
        open={!!fiscalSale}
        vendaId={fiscalSale?.vendaId}
        documento={fiscalSale?.documento}
        nome={fiscalSale?.nome}
        inscricaoEstadual={fiscalSale?.inscricaoEstadual}
        modelo={fiscalSale?.modelo}
        troco={fiscalSale?.troco}
        autoEmit
        onClose={() => setFiscalSale(null)}
      />
      <PaymentModal
        visible={modalPagamentoVisible}
        onCancel={() => setModalPagamentoVisible(false)}
        onConfirm={finalizarVenda}
        totalVendaAtual={totalVendaAtual}
        formaPagamento={formaPagamento}
        valoresPorForma={valoresPorForma}
        toggleFormaPagamento={toggleFormaPagamento}
        handleValorPagamentoChange={handleValorPagamentoChange}
        valorRecebido={valorRecebido}
        setValorRecebido={setValorRecebido}
        troco={troco}
        totalPago={totalPago}
        isMobile={false}
        gerarCupomState={gerarCupomState}
        setGerarCupomState={setGerarCupomState}
        cupomCnpj={cupomCnpj}
        setCupomCnpj={setCupomCnpj}
        cupomObs={cupomObs}
        setCupomObs={setCupomObs}
        fiscalReady={fiscalReady}
        emitirNota={emitirNota}
        setEmitirNota={setEmitirNota}
        notaDocumento={notaDocumento}
        setNotaDocumento={setNotaDocumento}
        clienteDocumento={selectedCliente?.cpf_cnpj}
        notaIe={notaIe}
        setNotaIe={setNotaIe}
        notaModelo={notaModelo}
        setNotaModelo={setNotaModelo}
        loading={loading}
      />

      <BarcodeScanner
        visible={scannerVisible}
        continuous
        onDetect={handleBarcodeDetected}
        onClose={() => setScannerVisible(false)}
      />

      <OpenCaixaModal
        visible={modalAbrirCaixaVisible}
        onCancel={() => setModalAbrirCaixaVisible(false)}
        onConfirm={handleConfirmOpenCaixa}
        loading={loading}
        isMobile={isMobile}
      />

      <CloseCaixaModal
        visible={modalFecharCaixaVisible}
        onCancel={() => setModalFecharCaixaVisible(false)}
        onConfirm={handleConfirmCloseCaixa}
        loading={loading}
        caixa={caixa}
        resumoVendas={resumoVendas}
        valorAbertura={valorAbertura}
      />
    </Layout>
  );
};

export default Checkout;
