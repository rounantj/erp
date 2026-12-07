import React, { useCallback, useEffect, useRef, useState } from "react";
import { Button, Input, Modal, Spin, Typography } from "antd";
import { BarcodeOutlined, CameraOutlined, CheckCircleFilled, CloseCircleFilled, ReloadOutlined, SwapOutlined, ThunderboltOutlined } from "@ant-design/icons";
import { BarcodeDetector as ZXingBarcodeDetector, prepareZXingModule } from "barcode-detector/ponyfill";

const { Text } = Typography;

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf"];
const RETAIL = new Set(["ean_13", "ean_8", "upc_a", "upc_e"]);
const CHECKSUMMED = new Set(["ean_13", "ean_8", "upc_a"]);
const CAMERA_KEY = "scanner.cameraId";
/** O mesmo código só conta de novo depois de sumir da câmera por esse tempo (afastar e aproximar o produto). */
const SAME_CODE_GONE_MS = 1000;

let detectorPromise = null;

/** Leitor nativo do aparelho (Chrome/Android, via ML Kit) quando existe; senão ZXing em WebAssembly (iPhone, Firefox). */
function getDetector() {
  if (!detectorPromise) {
    detectorPromise = (async () => {
      const Native = typeof window !== "undefined" ? window.BarcodeDetector : undefined;
      if (Native?.getSupportedFormats) {
        try {
          const supported = await Native.getSupportedFormats();
          const formats = FORMATS.filter((f) => supported.includes(f));
          if (formats.includes("ean_13")) return new Native({ formats });
        } catch (e) {
          // Sem Google Play Services o nativo não lê nada; segue para o ZXing.
        }
      }
      prepareZXingModule({
        overrides: {
          locateFile: (path, prefix) => (path.endsWith(".wasm") ? `${process.env.PUBLIC_URL || ""}/zxing_reader.wasm` : prefix + path),
        },
      });
      return new ZXingBarcodeDetector({ formats: FORMATS });
    })().catch((err) => {
      detectorPromise = null;
      throw err;
    });
  }
  return detectorPromise;
}

/** Dígito verificador de EAN-8/EAN-13/UPC-A: descarta leituras parciais. */
const validRetailCode = (code) => {
  if (!/^\d{8}$|^\d{12,13}$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop();
  const sum = digits.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
};

const isBackCamera = (d) => /back|rear|traseira|environment|facing back/i.test(d.label || "");
const isSpecialLens = (d) => /ultra|wide|grande|tele|dual|triple|tripla|dupla|macro|depth/i.test(d.label || "");

/** Ordena as câmeras traseiras deixando a principal primeiro ("camera2 0" no Android, "Câmera Traseira" no iPhone). */
const rankBackCameras = (devices) =>
  devices
    .filter((d) => d.kind === "videoinput" && isBackCamera(d))
    .sort((a, b) => Number(isSpecialLens(a)) - Number(isSpecialLens(b)) || (a.label || "").localeCompare(b.label || "", undefined, { numeric: true }));

const capabilitiesOf = (track) => {
  try {
    return track?.getCapabilities ? track.getCapabilities() : {};
  } catch (e) {
    return {};
  }
};

/** true/false quando o navegador informa; null quando não informa (iPhone), e aí não dá para julgar. */
const hasAutofocus = (track) => {
  const modes = capabilitiesOf(track).focusMode;
  return Array.isArray(modes) ? modes.includes("continuous") : null;
};

const openStream = (deviceId) =>
  navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: "environment" } }),
      width: { ideal: 1920 },
      height: { ideal: 1080 },
    },
  });

const stopStream = (stream) => stream?.getTracks().forEach((t) => t.stop());

/** Foco contínuo e um pouco de zoom: o cliente segura o produto mais longe, onde a lente consegue focar. */
async function tuneTrack(track) {
  const caps = capabilitiesOf(track);
  if (caps.focusMode?.includes("continuous")) {
    await track.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {});
  }
  if (caps.zoom && caps.zoom.max >= 1.5) {
    await track.applyConstraints({ advanced: [{ zoom: Math.min(2, caps.zoom.max) }] }).catch(() => {});
  }
  return { torch: !!caps.torch };
}

let audioCtx = null;
const beep = () => {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = "square";
    osc.frequency.value = 1800;
    gain.gain.value = 0.08;
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.09);
  } catch (e) {
    // Sem áudio não tem problema; a vibração e o aviso na tela bastam.
  }
  if (navigator.vibrate) navigator.vibrate(60);
};

const errorMessage = (err) => {
  if (!window.isSecureContext) return "A câmera só funciona com o sistema aberto em https.";
  if (!navigator.mediaDevices?.getUserMedia) return "Este navegador não libera a câmera. Use o Chrome ou o Safari atualizados.";
  if (err?.name === "NotAllowedError") return "A câmera foi bloqueada. Libere o acesso à câmera nas configurações do navegador para este site.";
  if (err?.name === "NotFoundError" || err?.name === "OverconstrainedError") return "Nenhuma câmera encontrada neste aparelho.";
  if (err?.name === "NotReadableError") return "A câmera está sendo usada por outro aplicativo. Feche-o e tente de novo.";
  return "Não foi possível abrir a câmera.";
};

/**
 * Leitor de código de barras pela câmera.
 * Com `continuous`, continua aberto depois de cada leitura (bom para passar vários produtos no caixa);
 * `onDetect` pode devolver `{ ok, message }` para mostrar o resultado sobre a câmera.
 */
const BarcodeScanner = ({ onDetect, onClose, visible, continuous = false }) => {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const loopRef = useRef(null);
  const sessionRef = useRef(0);
  const onDetectRef = useRef(onDetect);
  const lastReadRef = useRef({ code: null, at: 0, count: 0 });
  const acceptedRef = useRef({ code: null, lastSeen: 0 });

  const [status, setStatus] = useState("idle");
  const [error, setError] = useState(null);
  const [cameras, setCameras] = useState([]);
  const [cameraId, setCameraId] = useState(null);
  const [torch, setTorch] = useState({ available: false, on: false });
  const [feedback, setFeedback] = useState(null);
  const [manualCode, setManualCode] = useState("");

  useEffect(() => {
    onDetectRef.current = onDetect;
  }, [onDetect]);

  const stop = useCallback(() => {
    sessionRef.current += 1;
    if (loopRef.current) clearTimeout(loopRef.current);
    loopRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const showFeedback = useCallback((fb) => {
    setFeedback(fb);
    setTimeout(() => setFeedback((cur) => (cur === fb ? null : cur)), 1800);
  }, []);

  const accept = useCallback(
    async (code) => {
      beep();
      acceptedRef.current = { code, lastSeen: Date.now() };
      if (!continuous) {
        stop();
        onDetectRef.current?.(code);
        return;
      }
      const pending = { ok: true, message: `Lido: ${code}`, code };
      showFeedback(pending);
      try {
        const result = await onDetectRef.current?.(code);
        if (result && typeof result === "object") showFeedback({ ok: result.ok !== false, message: result.message || code, code });
      } catch (e) {
        showFeedback({ ok: false, message: "Não foi possível buscar o produto", code });
      }
    },
    [continuous, stop, showFeedback]
  );

  /** Lê só a faixa do meio da imagem, onde fica a mira: mais rápido e sem pegar códigos vizinhos. */
  const scanLoop = useCallback(
    async (session) => {
      const video = videoRef.current;
      if (session !== sessionRef.current || !video) return;
      let delay = 60;
      try {
        if (video.readyState >= 2 && video.videoWidth) {
          const detector = await getDetector();
          const vw = video.videoWidth;
          const vh = video.videoHeight;
          const cropH = Math.round(vh * 0.6);
          const canvas = canvasRef.current || (canvasRef.current = document.createElement("canvas"));
          canvas.width = vw;
          canvas.height = cropH;
          canvas.getContext("2d", { willReadFrequently: true }).drawImage(video, 0, (vh - cropH) / 2, vw, cropH, 0, 0, vw, cropH);
          const found = await detector.detect(canvas);
          if (session !== sessionRef.current) return;

          for (const item of found) {
            const code = String(item.rawValue || "").trim();
            if (!code) continue;
            if (CHECKSUMMED.has(item.format) && !validRetailCode(code.length === 12 ? `0${code}` : code)) continue;

            // Códigos que não são EAN não têm dígito verificador forte: exige duas leituras iguais seguidas.
            const last = lastReadRef.current;
            const now = Date.now();
            const count = last.code === code && now - last.at < 1200 ? last.count + 1 : 1;
            lastReadRef.current = { code, at: now, count };
            if (!RETAIL.has(item.format) && count < 2) continue;

            const prev = acceptedRef.current;
            if (prev.code === code && now - prev.lastSeen < SAME_CODE_GONE_MS) {
              prev.lastSeen = now;
              continue;
            }

            await accept(code);
            if (!continuous) return;
            break;
          }
        }
      } catch (e) {
        delay = 300;
      }
      if (session === sessionRef.current) loopRef.current = setTimeout(() => scanLoop(session), delay);
    },
    [accept, continuous]
  );

  const start = useCallback(
    async (preferredId) => {
      stop();
      const session = sessionRef.current;
      setStatus("starting");
      setError(null);
      setTorch({ available: false, on: false });
      getDetector().catch(() => {});

      try {
        if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) throw new Error("insecure");

        const saved = preferredId || localStorage.getItem(CAMERA_KEY);
        let stream = null;
        if (saved) stream = await openStream(saved).catch(() => null);
        if (!stream) stream = await openStream(null);

        // Com a permissão dada, os nomes das câmeras aparecem e dá para escolher a lente principal.
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        const back = rankBackCameras(devices);
        let track = stream.getVideoTracks()[0];
        let currentId = track?.getSettings?.().deviceId;

        // Muitos celulares entregam a lente ultra-angular (sem foco de perto) para "câmera traseira".
        // Sem câmera salva, troca para a lente principal e, se ainda não tiver autofoco, testa as outras.
        if (!preferredId && !saved && back.length > 1) {
          const switchTo = async (id) => {
            const previous = stream.getVideoTracks()[0]?.getSettings?.().deviceId;
            stopStream(stream);
            const next = await openStream(id).catch(() => null);
            return next || (await openStream(previous).catch(() => openStream(null)));
          };
          if (back[0].deviceId !== currentId && (hasAutofocus(track) === false || isSpecialLens({ label: track?.label }))) {
            stream = await switchTo(back[0].deviceId);
          }
          for (const cam of back) {
            if (hasAutofocus(stream.getVideoTracks()[0]) !== false) break;
            if (cam.deviceId === stream.getVideoTracks()[0]?.getSettings?.().deviceId) continue;
            stream = await switchTo(cam.deviceId);
          }
        }

        if (session !== sessionRef.current) {
          stopStream(stream);
          return;
        }

        track = stream.getVideoTracks()[0];
        currentId = track?.getSettings?.().deviceId || null;
        streamRef.current = stream;
        setCameras(back.length ? back : devices.filter((d) => d.kind === "videoinput"));
        setCameraId(currentId);
        if (currentId && back.some((c) => c.deviceId === currentId)) localStorage.setItem(CAMERA_KEY, currentId);

        const { torch: torchAvailable } = await tuneTrack(track);
        setTorch({ available: torchAvailable, on: false });

        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play().catch(() => {});
        setStatus("scanning");
        scanLoop(session);
      } catch (err) {
        if (session !== sessionRef.current) return;
        stop();
        setError(errorMessage(err));
        setStatus("error");
      }
    },
    [stop, scanLoop]
  );

  useEffect(() => {
    if (!visible) {
      stop();
      setStatus("idle");
      setFeedback(null);
      return undefined;
    }
    lastReadRef.current = { code: null, at: 0, count: 0 };
    acceptedRef.current = { code: null, lastSeen: 0 };
    const timer = setTimeout(() => start(), 150);
    return () => {
      clearTimeout(timer);
      stop();
    };
    // Só `visible`: reabrir a câmera a cada render do checkout impedia a leitura.
  }, [visible]);

  const switchCamera = () => {
    if (cameras.length < 2) return;
    const idx = cameras.findIndex((c) => c.deviceId === cameraId);
    const next = cameras[(idx + 1) % cameras.length];
    localStorage.setItem(CAMERA_KEY, next.deviceId);
    start(next.deviceId);
  };

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const on = !torch.on;
    try {
      await track.applyConstraints({ advanced: [{ torch: on }] });
      setTorch({ available: true, on });
    } catch (e) {
      setTorch({ available: false, on: false });
    }
  };

  const handleClose = () => {
    stop();
    setManualCode("");
    setError(null);
    onClose();
  };

  const handleManualSubmit = (value) => {
    const code = String(value || manualCode).trim();
    if (!code) return;
    setManualCode("");
    if (continuous) {
      accept(code);
    } else {
      stop();
      onDetectRef.current?.(code);
    }
  };

  const cameraName = (cameras.find((c) => c.deviceId === cameraId)?.label || "").replace(/\(.*?\)/g, "").trim();

  return (
    <Modal
      title={continuous ? "Ler produtos" : "Ler código de barras"}
      open={visible}
      onCancel={handleClose}
      footer={
        <Button type={continuous ? "primary" : "default"} onClick={handleClose} block>
          {continuous ? "Concluir" : "Fechar"}
        </Button>
      }
      width={520}
      centered
      destroyOnClose
      styles={{ body: { paddingTop: 4 } }}
    >
      <div
        style={{
          position: "relative",
          width: "100%",
          aspectRatio: "4 / 3",
          maxHeight: "56vh",
          background: "#000",
          borderRadius: 12,
          overflow: "hidden",
        }}
      >
        <video ref={videoRef} playsInline muted autoPlay style={{ width: "100%", height: "100%", objectFit: "cover", display: status === "error" ? "none" : "block" }} />

        {status !== "error" && (
          <div style={{ position: "absolute", inset: 0, pointerEvents: "none", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <div
              style={{
                width: "86%",
                height: "38%",
                borderRadius: 10,
                border: `3px solid ${feedback ? (feedback.ok ? "#22c55e" : "#ef4444") : "rgba(255,255,255,0.9)"}`,
                boxShadow: "0 0 0 9999px rgba(0,0,0,0.35)",
                position: "relative",
                transition: "border-color 0.15s",
              }}
            >
              {status === "scanning" && !feedback && (
                <div style={{ position: "absolute", left: 8, right: 8, top: "50%", height: 2, background: "rgba(239,68,68,0.85)", boxShadow: "0 0 8px rgba(239,68,68,0.9)" }} />
              )}
            </div>
          </div>
        )}

        {status === "starting" && (
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.6)" }}>
            <Spin size="large" />
            <Text style={{ color: "#fff", marginTop: 12 }}>Abrindo a câmera…</Text>
          </div>
        )}

        {feedback && (
          <div
            style={{
              position: "absolute",
              left: 12,
              right: 12,
              bottom: 12,
              padding: "10px 12px",
              borderRadius: 10,
              background: feedback.ok ? "rgba(22,163,74,0.95)" : "rgba(220,38,38,0.95)",
              color: "#fff",
              fontWeight: 600,
              display: "flex",
              gap: 8,
              alignItems: "center",
            }}
          >
            {feedback.ok ? <CheckCircleFilled /> : <CloseCircleFilled />}
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{feedback.message}</span>
          </div>
        )}

        {status === "scanning" && (torch.available || cameras.length > 1) && (
          <div style={{ position: "absolute", top: 10, right: 10, display: "flex", gap: 8 }}>
            {torch.available && (
              <Button shape="circle" size="large" type={torch.on ? "primary" : "default"} icon={<ThunderboltOutlined />} onClick={toggleTorch} aria-label="Lanterna" />
            )}
            {cameras.length > 1 && <Button shape="circle" size="large" icon={<SwapOutlined />} onClick={switchCamera} aria-label="Trocar câmera" />}
          </div>
        )}

        {status === "error" && (
          <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 20, background: "#f5f5f4", textAlign: "center" }}>
            <CameraOutlined style={{ fontSize: 44, color: "#a8a29e", marginBottom: 12 }} />
            <Text type="danger" style={{ marginBottom: 12 }}>
              {error}
            </Text>
            <Button icon={<ReloadOutlined />} onClick={() => start()}>
              Tentar de novo
            </Button>
          </div>
        )}
      </div>

      {status === "scanning" && (
        <Text type="secondary" style={{ display: "block", textAlign: "center", marginTop: 8, fontSize: 13 }}>
          Segure o produto a uns 20 cm, com o código deitado dentro da moldura.
          {cameras.length > 1 && cameraName ? ` Câmera: ${cameraName}. Se ficar desfocado, toque em trocar câmera.` : ""}
        </Text>
      )}

      <div style={{ marginTop: 14 }}>
        <Text strong style={{ display: "block", marginBottom: 6 }}>
          <BarcodeOutlined style={{ marginRight: 6 }} />
          Ou digite o código
        </Text>
        <Input.Search
          placeholder="Código de barras ou ID"
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          onSearch={handleManualSubmit}
          enterButton="Buscar"
          size="large"
          inputMode="numeric"
        />
      </div>
    </Modal>
  );
};

export default BarcodeScanner;
