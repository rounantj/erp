import dayjs from "dayjs";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);

/**
 * Datas de venda e de caixa (colunas TIMESTAMP sem fuso) chegam da API como
 * "2026-12-16T10:19:55.180Z", mas o relógio gravado é o de São Paulo, não UTC.
 * O Postgres grava now() no fuso da sessão (America/Sao_Paulo) e a API, rodando
 * em UTC, devolve esse horário marcado como UTC. Ler em UTC mostra o horário
 * gravado, que já é o de São Paulo, sem depender do fuso do aparelho.
 *
 * Use só para essas colunas. Datas TIMESTAMPTZ (fiscal, WhatsApp) já vêm como
 * instante correto e devem continuar com dayjs(data) normal.
 */
export const dbDate = (value) => dayjs.utc(value);

/** "Agora" no horário de São Paulo, para comparar "hoje"/"ontem". */
export const nowSaoPauloDb = () => dayjs.utc().utcOffset(-3);
