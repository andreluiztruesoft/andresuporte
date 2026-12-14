import crypto from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";

const DEFAULT_TIMEZONE = "America/Sao_Paulo";

declare global {
  var __truesoftSessionSecret: Buffer | undefined;
}

function getTodayDateString(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: DEFAULT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function getSigningKey(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured) {
    return crypto.createHash("sha256").update(configured).digest();
  }

  const dbUrl = process.env.DATABASE_URL?.trim();
  if (dbUrl) {
    return crypto
      .createHmac("sha256", "truesoft-session-key-v1")
      .update(dbUrl)
      .digest();
  }

  if (!globalThis.__truesoftSessionSecret) {
    globalThis.__truesoftSessionSecret = crypto.randomBytes(32);
  }
  return globalThis.__truesoftSessionSecret;
}

function verifySessionToken(authHeader: string | undefined): boolean {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return false;
  }

  const token = authHeader.slice("Bearer ".length).trim();
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return false;

  const encodedPayload = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);
  if (!encodedPayload || !providedSig) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSigningKey())
    .update(encodedPayload)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return false;
  }

  try {
    const raw = Buffer.from(encodedPayload, "base64url").toString("utf8");
    const parsed = JSON.parse(raw) as { d?: unknown; exp?: unknown };
    const todayDate = getTodayDateString();
    return (
      typeof parsed.d === "string" &&
      parsed.d === todayDate &&
      typeof parsed.exp === "number" &&
      Date.now() < parsed.exp
    );
  } catch {
    return false;
  }
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
  res.end(JSON.stringify(payload));
}

const DEFAULT_DROPBOX_URL =
  "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/ANtT3RuihAOgeAyWS_DU-j8?rlkey=kt7dugthnbm5i0yxq0nc00qoj&st=eozgl2gu&e=1&dl=0";

const DEFAULT_DROPBOX_ZIP_URL =
  "https://www.dropbox.com/scl/fo/8a4q1l47w88ytfyxpn8em/ANtT3RuihAOgeAyWS_DU-j8?rlkey=kt7dugthnbm5i0yxq0nc00qoj&st=eozgl2gu&e=1&dl=1";

const SERVER_MANUAL_TEXT = `======================================================================
TRUESOFT SISTEMAS - FUNCIONAMENTO DO SUPORTE TÉCNICO
======================================================================

Acesso ao Sistema:
Link: https://app.powergestor.com
Login: 
Senha:

----------------------------------------------------------------------
CONTATOS DO SUPORTE:
----------------------------------------------------------------------
• Whatsapp do Suporte:
  (83) 98801-5825

• Central Telefônica do Suporte:
  (83) 3512-5825 ou (83) 3142-0007

----------------------------------------------------------------------
FUNCIONAMENTO DO SUPORTE:
----------------------------------------------------------------------
Nosso atendimento técnico é estruturado para garantir agilidade e
eficiência, priorizando chamados críticos que afetam diretamente as
vendas e a operação da sua empresa. Os atendimentos são classificados
por nível de urgência (Vermelho, Amarelo e Verde).

----------------------------------------------------------------------
HORÁRIO DE FUNCIONAMENTO DO SUPORTE:
----------------------------------------------------------------------
• Segunda a Sexta: das 08:00 às 18:00
• Sábado: das 08:00 às 17:00

----------------------------------------------------------------------
PLANTÃO TÉCNICO:
----------------------------------------------------------------------
• Plantão das 18:00 às 22:00 no telefone: (83) 98889-7051
  (Atendimento emergencial para chamados urgentes e sistema parado)

----------------------------------------------------------------------
PRAZOS DE ATENDIMENTO E PRIORIDADES:
----------------------------------------------------------------------
[VERMELHO - MUITO URGENTE]
• Prazo de atendimento: de 15 a 20 minutos (prioridade máxima imediata).
• Escopo:
  - Problemas no Caixa PDV (TEF, emissão de NFC-e, NF-e de vendas, devoluções);
  - MDF-e e Romaneio de entrega;
  - Sistema completamente indisponível ou travado.

[AMARELO - POUCO URGENTE]
• Prazo de atendimento: em até 1 (uma) Hora.
• Escopo:
  - Dúvidas gerais de operação (Financeiro, Comercial, Estoque e módulos);
  - Entrada de notas fiscais, ajustes de estoque e inventário;
  - Configuração ou ajustes de etiquetas de preço;
  - Instalação do sistema em novos computadores;
  - Instabilidades em módulos que não impeçam a venda imediata.
  * Obs: Correções técnicas dependem de prazo específico após análise.

[VERDE - NÃO URGENTE]
• Prazo de atendimento: Agendado de acordo com a necessidade da empresa.
• Escopo:
  - Solicitação de novos relatórios e ajustes em relatórios existentes;
  - Sugestão de novas funcionalidades (mediante viabilidade técnica);
  - Treinamento com novos colaboradores ou módulos ainda não utilizados;
  - Solicitação de visitas técnicas.

* Obs Geral: Todos os prazos podem ser encurtados de acordo com a
  disponibilidade imediata da equipe de analistas da Truesoft.

======================================================================
Truesoft Sistemas - Suporte Técnico Especializado
======================================================================
`;

const SERVER_VIDEO_LESSONS = [
  {
    id: "1197339970",
    number: 1,
    title: "GERAÇÃOD DE ROMANEIO",
    module: "Entregas & Romaneio",
    url: "https://vimeo.com/1197339970",
    description: "Olá! Neste vídeo vou apresentar a tela de Romaneio do Power Gestor e mostrar, na prática, como realizar o controle das entregas de forma simples e organizada.",
    duration: "16 min",
    thumbnail: "https://i.vimeocdn.com/video/2163644415-ff537ae9ac7dfc35a7cf77a00ba1321f0c73e379563025a4d96dfe8d82d02fc2-d_200x150?region=us",
    uploadDate: "2026-06-01 07:29:46"
  },
  {
    id: "757337524",
    number: 2,
    title: "AJUSTE DE GRADE",
    module: "Grades & Variantes",
    url: "https://vimeo.com/757337524",
    description: "",
    duration: "5 min",
    thumbnail: "https://i.vimeocdn.com/video/1521189266-798e1dd932f4145867b8ef1fd425519ffd8258322059d7bc82ffd5fbb7260aa3-d_200x150?region=us",
    uploadDate: "2022-10-05 16:44:51"
  },
  {
    id: "742021386",
    number: 3,
    title: "Impressão de Etiqueta Avulsa",
    module: "Impressão & Etiquetas",
    url: "https://vimeo.com/742021386",
    description: "",
    duration: "2 min",
    thumbnail: "https://i.vimeocdn.com/video/1493060146-03f14a6983c404e34be1128a6412ac37660fc6cf6b43558e2cc5f65530025c61-d_200x150?region=us",
    uploadDate: "2022-08-22 16:22:41"
  },
  {
    id: "740781027",
    number: 4,
    title: "DEVOLUÇÃO DE COMPRA",
    module: "Compras & Devolução",
    url: "https://vimeo.com/740781027",
    description: "",
    duration: "4 min",
    thumbnail: "https://i.vimeocdn.com/video/1490580768-9e2d9e4f26892c8dfb61a1e15ee156f882fea383ebdd612c655f6632c82b15ee-d_200x150?region=us",
    uploadDate: "2022-08-18 11:05:03"
  },
  {
    id: "740711364",
    number: 5,
    title: "CONCILIAÇÃO BANCARIA",
    module: "Financeiro & Contas",
    url: "https://vimeo.com/740711364",
    description: "",
    duration: "4 min",
    thumbnail: "https://i.vimeocdn.com/video/1490461920-0e77c8e582c253f6908cea0a6d74d4859ed96a3d1711fbd1e64e1a62ecce11a1-d_200x150?region=us",
    uploadDate: "2022-08-18 07:31:50"
  },
  {
    id: "740711322",
    number: 6,
    title: "CADASTRO DETALHADO DE DESPESAS E RECEITAS",
    module: "Cadastros",
    url: "https://vimeo.com/740711322",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1490462122-a82ea79df74c6a231bdfb2cdaa0b5d6845862c93bd6d85adb5413f01739ca119-d_200x150?region=us",
    uploadDate: "2022-08-18 07:31:41"
  },
  {
    id: "740711276",
    number: 7,
    title: "CADASTRO SIMPLIFICADO DE DESPESAS E RECEITAS",
    module: "Cadastros",
    url: "https://vimeo.com/740711276",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1490462062-735983f8dc314f31d3c2942837c652775cdecef558b8ee72b3ad5ad2c3c91ccf-d_200x150?region=us",
    uploadDate: "2022-08-18 07:31:30"
  },
  {
    id: "740711228",
    number: 8,
    title: "VISUALIZAÇÃO DE RELATORIOS",
    module: "Ordem de Serviço",
    url: "https://vimeo.com/740711228",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1490461747-3cb9e8d18c29043af69fa39207b74fcb75dc9a90029af1acf2246c586c22d801-d_200x150?region=us",
    uploadDate: "2022-08-18 07:31:21"
  },
  {
    id: "740711183",
    number: 9,
    title: "DEVOLUÇÃO SEM VENDA DE ORIGEM",
    module: "Compras & Devolução",
    url: "https://vimeo.com/740711183",
    description: "",
    duration: "2 min",
    thumbnail: "https://i.vimeocdn.com/video/1490461660-e56be8d5c67cd7e0581e3f3d5453471fef00a3564320ed8b20aa6f0fbfb256fd-d_200x150?region=us",
    uploadDate: "2022-08-18 07:31:11"
  },
  {
    id: "740711135",
    number: 10,
    title: "BAIXA POR LOTE",
    module: "Geral",
    url: "https://vimeo.com/740711135",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1490461565-9f607a3fd9d6c854d54a2f4e99ed96000c8e45aa6a32b714e7b77f58a4cbde64-d_200x150?region=us",
    uploadDate: "2022-08-18 07:31:02"
  },
  {
    id: "740711097",
    number: 11,
    title: "CADASTRO DE SERVIÇOS",
    module: "Cadastros",
    url: "https://vimeo.com/740711097",
    description: "",
    duration: "2 min",
    thumbnail: "https://i.vimeocdn.com/video/1490461530-82710b343c636143cfded37c38a7ad457551d3b16b9ac51ccb71c437553a6d8d-d_200x150?region=us",
    uploadDate: "2022-08-18 07:30:52"
  },
  {
    id: "740711052",
    number: 12,
    title: "GESTÃO DE DOCUMENTOS FISCAIS",
    module: "Ordem de Serviço",
    url: "https://vimeo.com/740711052",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1490461396-78327019952cd4f6789c03c563b6d0f77de43271692fab6c9ac2a0dbb894a49f-d_200x150?region=us",
    uploadDate: "2022-08-18 07:30:43"
  },
  {
    id: "738720112",
    number: 13,
    title: "Cadastro de Item de Serviço",
    module: "Cadastros",
    url: "https://vimeo.com/738720112",
    description: "",
    duration: "2 min",
    thumbnail: "https://i.vimeocdn.com/video/1486448179-45e5225e17b08aeea1567688a6fff183e431a4db8fdb9c6b811a557b8d1c1366-d_200x150?region=us",
    uploadDate: "2022-08-11 14:41:32"
  },
  {
    id: "738719780",
    number: 14,
    title: "Cadastro de Unidades de Medida",
    module: "Cadastros",
    url: "https://vimeo.com/738719780",
    description: "",
    duration: "1 min",
    thumbnail: "https://i.vimeocdn.com/video/1486449345-880be855bcdc495d62da40e155419264b891112eb3c9ecb3f08d967665c65d6b-d_200x150?region=us",
    uploadDate: "2022-08-11 14:40:39"
  },
  {
    id: "738719618",
    number: 15,
    title: "Cadastro de Clientes e Heranças de Cadastro",
    module: "Cadastros",
    url: "https://vimeo.com/738719618",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1486452117-4122175aebe2a8eb5b31a6dc6fd53e26c8c800314cc7492beacb0af34142a6f3-d_200x150?region=us",
    uploadDate: "2022-08-11 14:40:11"
  },
  {
    id: "738719524",
    number: 16,
    title: "CONFIGURAÇÃO DE REGRA TRIBUTÁRIA",
    module: "Fiscal & Tributário",
    url: "https://vimeo.com/738719524",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1486442751-333e606afb486dfed11b1b2d8be3be6eb7ea3c0e7ac293351c14bc5723188f91-d_200x150?region=us",
    uploadDate: "2022-08-11 14:39:55"
  },
  {
    id: "738719417",
    number: 17,
    title: "Cadastro do Usuário do Sistema",
    module: "Cadastros",
    url: "https://vimeo.com/738719417",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1486453314-175fc293297123232804e400290a0e4022954a5a4be70327cdd1f5c2b5e6d977-d_200x150?region=us",
    uploadDate: "2022-08-11 14:39:35"
  },
  {
    id: "738719365",
    number: 18,
    title: "CADASTRO DE PERFIS DE SEGURANÇA",
    module: "Cadastros",
    url: "https://vimeo.com/738719365",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1486442529-7935ef2b4809d69deea2b7c3789031266125442e87305b8359973d16c0bd6504-d_200x150?region=us",
    uploadDate: "2022-08-11 14:39:21"
  },
  {
    id: "738719320",
    number: 19,
    title: "CADASTRO DE CENTRO DE CUSTO",
    module: "Financeiro & Contas",
    url: "https://vimeo.com/738719320",
    description: "",
    duration: "2 min",
    thumbnail: "https://i.vimeocdn.com/video/1486442226-40c4c1a5629e556817aa95b0c4186e5c5a648a580254fcd6931b9f812621c5de-d_200x150?region=us",
    uploadDate: "2022-08-11 14:39:11"
  },
  {
    id: "738719218",
    number: 20,
    title: "CADASTRO DE CATEGORIAS FINANCEIRAS",
    module: "Financeiro & Contas",
    url: "https://vimeo.com/738719218",
    description: "",
    duration: "4 min",
    thumbnail: "https://i.vimeocdn.com/video/1486441937-4e07da5f0495316e7475b5536ed94b03300335faa05c5d6f8c0f22eddabd5ee8-d_200x150?region=us",
    uploadDate: "2022-08-11 14:38:50"
  },
  {
    id: "738719156",
    number: 21,
    title: "CADASTRO DE ATRIBUTOS E PERFIS DA GRADE",
    module: "Grades & Variantes",
    url: "https://vimeo.com/738719156",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1486445058-68fb5b25f1a5c5012a6effa1c0ce0836fd4fec533325e794d7efd33d1c1c587c-d_200x150?region=us",
    uploadDate: "2022-08-11 14:38:38"
  },
  {
    id: "738718835",
    number: 22,
    title: "Cadastro de Marcas",
    module: "Cadastros",
    url: "https://vimeo.com/738718835",
    description: "",
    duration: "1 min",
    thumbnail: "https://i.vimeocdn.com/video/1486446043-3ef73cf908df20a1ab2deac8e366c2582413ef0a3ba19d58d7fb8bd21935aecc-d_200x150?region=us",
    uploadDate: "2022-08-11 14:37:40"
  },
  {
    id: "738718793",
    number: 23,
    title: "CADASTRO DE GRUPOS E SUBGRUPOS",
    module: "Cadastros",
    url: "https://vimeo.com/738718793",
    description: "",
    duration: "2 min",
    thumbnail: "https://i.vimeocdn.com/video/1486440990-a6f27beda31988a0eea4ca740fa485ae7f35f3244f7b9d0fc9fb97a1d3f56d39-d_200x150?region=us",
    uploadDate: "2022-08-11 14:37:31"
  },
  {
    id: "738718689",
    number: 24,
    title: "CADASTRO DE TABELA DE PREÇO",
    module: "Cadastros",
    url: "https://vimeo.com/738718689",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1486440542-ca454d80c6df451228329f4e2f17675169a68d458a6ded8108234307beac4373-d_200x150?region=us",
    uploadDate: "2022-08-11 14:37:12"
  },
  {
    id: "738718610",
    number: 25,
    title: "CADASTRO DE OPERAÇÕES DE ESTOQUE",
    module: "Cadastros",
    url: "https://vimeo.com/738718610",
    description: "",
    duration: "4 min",
    thumbnail: "https://i.vimeocdn.com/video/1486440429-5961bd602e77efd8d1434b167545fee4e06e2fa7d47d5485961e506774478538-d_200x150?region=us",
    uploadDate: "2022-08-11 14:36:57"
  },
  {
    id: "738718575",
    number: 26,
    title: "CADASTRO DE LOCALIZAÇÕES",
    module: "Cadastros",
    url: "https://vimeo.com/738718575",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1486440495-763afa914cec430a5cbfd72c9d888163522378f9eb78368a59b203f622ea8439-d_200x150?region=us",
    uploadDate: "2022-08-11 14:36:50"
  },
  {
    id: "738718357",
    number: 27,
    title: "CADASTRO DE TIPO DE DOCUMENTO",
    module: "Cadastros",
    url: "https://vimeo.com/738718357",
    description: "",
    duration: "4 min",
    thumbnail: "https://i.vimeocdn.com/video/1486439868-967ff2e88caf1d5b373de62a6a84fb8802a3b70060463d3522df5c4f871116e1-d_200x150?region=us",
    uploadDate: "2022-08-11 14:36:09"
  },
  {
    id: "738718134",
    number: 28,
    title: "CADASTRO DE CONTA DE MOVIMENTAÇÃO",
    module: "Financeiro & Contas",
    url: "https://vimeo.com/738718134",
    description: "",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/1486439371-1c54995129dc61a314b8bc23984f5eddcb71a60c19f92acce077fdaa42ebefc5-d_200x150?region=us",
    uploadDate: "2022-08-11 14:35:28"
  },
  {
    id: "738718068",
    number: 29,
    title: "IMPORTACAO XML GRADE",
    module: "Grades & Variantes",
    url: "https://vimeo.com/738718068",
    description: "",
    duration: "9 min",
    thumbnail: "https://i.vimeocdn.com/video/1486439695-03b3f4a327b13cf47b2a4b59c3233f9880be7b09fc4899108c7fe140983a712b-d_200x150?region=us",
    uploadDate: "2022-08-11 14:35:15"
  },
  {
    id: "738718019",
    number: 30,
    title: "AJUSTE DE ESTOQUE",
    module: "Estoque & Produtos",
    url: "https://vimeo.com/738718019",
    description: "",
    duration: "6 min",
    thumbnail: "https://i.vimeocdn.com/video/1486439244-b42ea5046ee8ae22dba283a9dd36141e0df0ff40c63e17caf6056519edf2e7b7-d_200x150?region=us",
    uploadDate: "2022-08-11 14:35:03"
  },
  {
    id: "738717968",
    number: 31,
    title: "AJUSTE DE ESTOQUE GRADE",
    module: "Grades & Variantes",
    url: "https://vimeo.com/738717968",
    description: "",
    duration: "8 min",
    thumbnail: "https://i.vimeocdn.com/video/1486439551-c611e805603179a9ff1d40e7a3b5d9c27ff9901a5b2a1a7c201714cf6c38b51b-d_200x150?region=us",
    uploadDate: "2022-08-11 14:34:50"
  },
  {
    id: "690978219",
    number: 32,
    title: "CRM Whatsapp - Venda mais e fidelize seus clientes!",
    module: "Cadastros",
    url: "https://vimeo.com/690978219",
    description: "",
    duration: "1 min",
    thumbnail: "https://i.vimeocdn.com/video/1398951139-0838baad43c81e5d2289e428c35dbab881ed7ae7c1505aad83790cfd7b129cc6-d_200x150?region=us",
    uploadDate: "2022-03-22 10:45:05"
  },
  {
    id: "610002417",
    number: 33,
    title: "Inventário/ Balanço de estoque",
    module: "Estoque & Produtos",
    url: "https://vimeo.com/610002417",
    description: "",
    duration: "4 min",
    thumbnail: "https://i.vimeocdn.com/video/1246868364-7261c57cddff5911afade2e4ea9b0b256daa361afa0bf55e17608f11f533fe20-d_200x150?region=us",
    uploadDate: "2021-09-20 13:50:08"
  },
  {
    id: "578845127",
    number: 34,
    title: "Estoque - Baixa de XML da SEFAZ pelo sistema",
    module: "Compras & Devolução",
    url: "https://vimeo.com/578845127",
    description: "",
    duration: "2 min",
    thumbnail: "https://i.vimeocdn.com/video/1197476805-27757eba15bf40cf36b9579f1d4f9f5df9c0c3273ed41043348626260e1ef9bf-d_200x150?region=us",
    uploadDate: "2021-07-24 10:52:14"
  },
  {
    id: "578842922",
    number: 35,
    title: "Estoque - Geração de SPED",
    module: "Estoque & Produtos",
    url: "https://vimeo.com/578842922",
    description: "",
    duration: "1 min",
    thumbnail: "https://i.vimeocdn.com/video/1197471607-006d3fcb1217b76e1e271ca43e892e25a8eb764a689335c5e387f7ab516874b5-d_200x150?region=us",
    uploadDate: "2021-07-24 10:42:31"
  },
  {
    id: "578836915",
    number: 36,
    title: "Estoque - Baixa de XML's",
    module: "Compras & Devolução",
    url: "https://vimeo.com/578836915",
    description: "",
    duration: "1 min",
    thumbnail: "https://i.vimeocdn.com/video/1197456324-53ff3df149130cd01dd39f5d974a6de0e1736599e92ef0066f246fdc535def7d-d_200x150?region=us",
    uploadDate: "2021-07-24 10:14:22"
  },
  {
    id: "459087653",
    number: 37,
    title: "Baixa em Lote",
    module: "Geral",
    url: "https://vimeo.com/459087653",
    description: "Nessa vídeo aula você irá aprender como baixar várias contas simultaneamente de forma rápida e fácil.",
    duration: "1 min",
    thumbnail: "https://i.vimeocdn.com/video/959342254-d57663a20a9984a659cacfcc2189a0f1ffd87ce27952cf09fcad6a9c924958b5-d_200x150?region=us",
    uploadDate: "2020-09-17 14:26:34"
  },
  {
    id: "459085500",
    number: 38,
    title: "Contas a pagar - Detalhado",
    module: "Financeiro & Contas",
    url: "https://vimeo.com/459085500",
    description: "Nessa vídeo aula você vai aprender de forma bem mais detalhada o cadastramento de um pagamento no sistema Power Gestor.",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/959337832-bbae9843c15ad9c97495aef175f59ff7224143a66e7e667624fd6f8ab28cb9c4-d_200x150?region=us",
    uploadDate: "2020-09-17 14:20:53"
  },
  {
    id: "459079857",
    number: 39,
    title: "Contas a pagar - Localizar",
    module: "Financeiro & Contas",
    url: "https://vimeo.com/459079857",
    description: "Nessa vídeo aula você irá aprender como localizar contas a pagar ou contas pagas, como realizar a baixa das mesmas de maneira prática.",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/959334910-028482fde08a1e46a57dfc27320015d144578fc3f4ff4e7ed01298c76340632a-d_200x150?region=us",
    uploadDate: "2020-09-17 14:05:45"
  },
  {
    id: "459077194",
    number: 40,
    title: "Financeiro - Resumo",
    module: "Financeiro & Contas",
    url: "https://vimeo.com/459077194",
    description: "Nessa vídeo aula você terá de forma introdutória o funcionamento do financeiro no sistema Power Gestor.",
    duration: "2 min",
    thumbnail: "https://i.vimeocdn.com/video/959325251-b95fb872ffe4ccea92b95107bdb44425decd52fe6f34b92993a65854f7a0a9d4-d_200x150?region=us",
    uploadDate: "2020-09-17 13:57:56"
  },
  {
    id: "426035100",
    number: 41,
    title: "Cadastro de clientes a partir da tela de vendas PDV.",
    module: "Cadastros",
    url: "https://vimeo.com/426035100",
    description: "Essa vídeo aula ensina como cadastrar clientes de forma completa e simplificada direto da tela de vendas do sistema Power Gestor ERP.",
    duration: "1 min",
    thumbnail: "https://i.vimeocdn.com/video/903970985-835bdb2344365a6828f8f0968b3a821f2290e6e80dc705a8690867e54c9e7831-d_200x150?region=us",
    uploadDate: "2020-06-04 17:25:24"
  },
  {
    id: "423032421",
    number: 42,
    title: "Descontos, análise de lucro e exclusão de produtos da venda.",
    module: "Vendas & PDV",
    url: "https://vimeo.com/423032421",
    description: "Nessa vídeo aula iremos ensinar como aplicar descontos em percentual ou em valor, excluir produtos já adicionados na venda e analisar o lucro que cada produto vendido.",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/899472969-bc845ee3f202be3976a9cd252b9a0fcd430c8eddddd82be6af11bc7f3a3b8fc3-d_200x150?region=us",
    uploadDate: "2020-05-27 00:29:06"
  },
  {
    id: "423027988",
    number: 43,
    title: "Devolução de vendas e Troca",
    module: "Compras & Devolução",
    url: "https://vimeo.com/423027988",
    description: "Essa vídeo aula detalha como é realizado o processo de trocas e devoluções no sistema Power Gestor.",
    duration: "3 min",
    thumbnail: "https://i.vimeocdn.com/video/899319486-549029b4d842026c928586606a8196f879504041dd5b669f0ce5c609654450d1-d_200x150?region=us",
    uploadDate: "2020-05-27 00:03:06"
  },
  {
    id: "423017435",
    number: 44,
    title: "Informações adicionais da NF-e . vendas",
    module: "Vendas & PDV",
    url: "https://vimeo.com/423017435",
    description: "Nessa vídeo aula mostraremos como preencher informações como: Observação da NF-e, valor do frete, seguro, transportadoras dentro outras informações.",
    duration: "1 min",
    thumbnail: "https://i.vimeocdn.com/video/899308359-4d50094d1f5b68fb6cff1621aff19284708e5e773e748ca8e1ef67dac729513f-d_200x150?region=us",
    uploadDate: "2020-05-26 23:03:04"
  },
  {
    id: "423016537",
    number: 45,
    title: "Operações de caixa - Abertura, sangria, suprimentos e fechamento do caixa.",
    module: "Financeiro & Contas",
    url: "https://vimeo.com/423016537",
    description: "Nessa vídeo aula iremos detalhar os processos de abertura, fechamento sangria dentre outras funções necessário para um bom controle do caixa.",
    duration: "2 min",
    thumbnail: "https://i.vimeocdn.com/video/899308803-56442663ac827bb4d4fb0291fc10024cdbbc5242102d52bbc10678813560fc4f-d_200x150?region=us",
    uploadDate: "2020-05-26 22:58:30"
  },
  {
    id: "423015262",
    number: 46,
    title: "Emissão de NF-e de vendas simplificada.",
    module: "Vendas & PDV",
    url: "https://vimeo.com/423015262",
    description: "Nessa vídeo aula iremos mostrar de forma rápida e fácil como emitir uma NF-e de vendas no sistema Power Gestor.",
    duration: "1 min",
    thumbnail: "https://i.vimeocdn.com/video/899309137-5c6394f6bd2180fcf1287a05aba02b88eb82bee136764e25093b259996e4a8cb-d_200x150?region=us",
    uploadDate: "2020-05-26 22:51:54"
  },
  {
    id: "423013866",
    number: 47,
    title: "Entrada no estoque por importação de XML detalhada.",
    module: "Compras & Devolução",
    url: "https://vimeo.com/423013866",
    description: "Essa vídeo aula ensinará passo a passo a entrada no estoque por importação do arquivo XML, de forma detalhada com várias dicas e recursos.",
    duration: "5 min",
    thumbnail: "https://i.vimeocdn.com/video/899309461-9136baf9ed4459686cfa4648f5dcd0bd58c90ef6c70492846dacb94274e3bbb4-d_200x150?region=us",
    uploadDate: "2020-05-26 22:44:57"
  },
  {
    id: "423011547",
    number: 48,
    title: "Entrada no estoque por importação de XML simplificado.",
    module: "Compras & Devolução",
    url: "https://vimeo.com/423011547",
    description: "Essa vídeo aula ensinará passo a passo a Entrada no estoque por importação do arquivo XML, de forma simplifica irá abordar detalhes simples da importação.",
    duration: "2 min",
    thumbnail: "https://i.vimeocdn.com/video/899309594-f94b27fbd249286fed14eff3b2de0054afeb5262a8b9de85267c9c6836245e05-d_200x150?region=us",
    uploadDate: "2020-05-26 22:33:20"
  },
  {
    id: "423009908",
    number: 49,
    title: "Cadastro de Produtos Rápido.",
    module: "Cadastros",
    url: "https://vimeo.com/423009908",
    description: "Esse vídeo ensinará passo a passo o cadastro de forma rápida e simplificada, focando nos campos principais do cadastro do produto.",
    duration: "1 min",
    thumbnail: "https://i.vimeocdn.com/video/899309735-2e5c5565304866d4ed875bc372afff40ce7bb316df74e787c89b5855b9be67a2-d_200x150?region=us",
    uploadDate: "2020-05-26 22:24:45"
  },
  {
    id: "423007523",
    number: 50,
    title: "Cadastro de Produtos Detalhado",
    module: "Cadastros",
    url: "https://vimeo.com/423007523",
    description: "Esse vídeo ensinará passo a passo o cadastro de forma detalhada do produto.",
    duration: "4 min",
    thumbnail: "https://i.vimeocdn.com/video/899309877-ec933311470e8bd0ec389f89f2b206be71708aa0a695b6bb0f6bc7727dd97e95-d_200x150?region=us",
    uploadDate: "2020-05-26 22:12:40"
  }
];

export default function handler(req: IncomingMessage, res: ServerResponse) {
  const method = (req.method || "GET").toUpperCase();
  if (method !== "GET") {
    res.setHeader("Allow", "GET");
    return sendJson(res, 405, {
      success: false,
      error: "Método não permitido.",
    });
  }

  if (!verifySessionToken(req.headers.authorization)) {
    return sendJson(res, 401, {
      success: false,
      error: "Acesso não autorizado. Digite a senha do dia para continuar.",
    });
  }

  return sendJson(res, 200, {
    success: true,
    portal: {
      dropbox: {
        url: DEFAULT_DROPBOX_URL,
        zipDownloadUrl: DEFAULT_DROPBOX_ZIP_URL,
        folderTitle: "TRUESOFT",
      },
      vimeoChannelUrl: "https://vimeo.com/powergestor",
      videoLessons: SERVER_VIDEO_LESSONS,
      manual: {
        text: SERVER_MANUAL_TEXT,
        filename: "Manual_Suporte_Truesoft.txt",
        hours: {
          weekdays: "08:00 às 18:00",
          saturday: "08:00 às 17:00",
          onCallLabel: "Plantão (18h às 22h):",
          onCallPhone: "(83) 98889-7051",
        },
        contacts: {
          whatsapp: "(83) 98801-5825",
          central: "(83) 3512-5825 / 3142-0007",
          onCall: "(83) 98889-7051",
        },
        productionUrl: "https://app.powergestor.com",
        productionHost: "app.powergestor.com",
        homologationUrl: "https://d2towid6322pn6.cloudfront.net/#/login",
        homologationHost: "d2towid6322pn6.cloudfront.net",
      },
    },
  });
}
