import React from "react";
import { message } from "antd";
import { SearchOutlined } from "@ant-design/icons";
import { formatDoc, onlyDigits } from "./fiscal-api";

export const IE_LOOKUP_URL = "https://dfe-portal.svrs.rs.gov.br/NFE/CCC";

/** Abre a consulta oficial de contribuintes (CCC) e copia o CNPJ para colar lá. */
const IeLookupLink = ({ cnpj }) => {
  const copy = () => {
    const digits = onlyDigits(cnpj);
    if (!digits || !navigator.clipboard) return;
    navigator.clipboard
      .writeText(digits)
      .then(() => message.success(`CNPJ ${formatDoc(digits)} copiado. Cole na consulta que abriu.`))
      .catch(() => {});
  };

  return (
    <a href={IE_LOOKUP_URL} target="_blank" rel="noopener noreferrer" onClick={copy} style={{ fontSize: 12 }}>
      <SearchOutlined /> Não sabe a IE? Consultar pelo CNPJ na SEFAZ
    </a>
  );
};

export default IeLookupLink;
