// =====================================
// APP.JS - BOT WHATSAPP + IA (GENÉRICO)
// =====================================
// Este arquivo não deve ser alterado para configurar o bot.
// As configurações são feitas em config.js e prompts.js.

require("dotenv").config();
const qrcode = require("qrcode-terminal");
const { Client, LocalAuth } = require("whatsapp-web.js");

const config = require("./config");
const { systemPrompt, mensagensFixas, fluxo, detalhesCertificados } = require("./prompts"); // ✅ CORRIGIDO: Importa detalhesCertificados
const { gerarResposta } = require("./iaService");
const tokenTracker = require("./tokenTracker"); // ✅ ADICIONADO: Importa o rastreador de tokens

// =====================================
// VALIDAÇÃO INICIAL
// =====================================
if (!process.env.GROQ_API_KEY) {
  console.error("❌ GROQ_API_KEY não encontrada no .env. O bot não funcionará sem ela.");
  process.exit(1);
}

// =====================================
// CONFIGURAÇÃO DO CLIENTE WHATSAPP
// =====================================
const client = new Client({
  authStrategy: new LocalAuth(),
  puppeteer: {
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  },
});

// =====================================
// EVENTOS DO CLIENTE WHATSAPP
// =====================================
client.on("qr", (qr) => {
  console.log(`📲 Escaneie o QR Code para ${config.nomeEmpresa}`);
  qrcode.generate(qr, { small: true });
});

client.on("ready", () => {
  console.log(`✅ WhatsApp conectado!`);
  console.log(`🚀 BOT ${config.nomeEmpresa} + Groq INICIADO`);
});

client.on("authenticated", () => {
  console.log(`🔐 Bot autenticado com sucesso!`);
});

client.on("disconnected", (reason) => {
  console.log(`⚠️ WhatsApp desconectado: ${reason}`);
});

client.initialize();

// =====================================
// UTILITÁRIOS
// =====================================
const delay = (ms) => new Promise((res) => setTimeout(res, ms));

// ✅ NOVO: Função para obter o JID (Jabber ID) de um número
async function getJid(number) {
  if (!number) return null;
  // Se já estiver no formato JID, retorna
  if (number.includes('@c.us') || number.includes('@g.us')) {
    return number;
  }
  // Tenta obter o JID do contato
  try {
    // client.getContactById pode falhar se o número não for um contato conhecido
    const contact = await client.getContactById(number);
    if (contact && contact.id && contact.id._serialized) {
      return contact.id._serialized;
    }
  } catch (e) {
    console.warn(`⚠️ Não foi possível obter JID para ${number}: ${e.message}`);
  }
  // Se não conseguir, tenta adicionar o @c.us
  return `${number.replace(/\D/g, '')}@c.us`;
}


// =====================================
// MAPAS GLOBAIS PARA GERENCIAMENTO DE CONVERSAS
// =====================================
const conversas = new Map();
const pendingBuffers = new Map();
const pendingTimers = new Map();
const chatsComAtendente = new Map();

// =====================================
// FUNÇÃO: DETECTAR SE É UMA DÚVIDA
// =====================================
function ehDuvida(mensagem, etapaAtual) {
  const msgTrim = mensagem.trim().toLowerCase();

  // Palavras-chave que indicam dúvida
  const palavrasChaveDuvida = [
    "explica", "explique", "o que é", "qual é", "como funciona", "diferença",
    "qual a diferença", "me explica", "me explique", "como é", "qual é melhor",
    "qual devo", "qual escolho", "qual recomenda", "preciso de", "é necessário",
    "é obrigatório", "quanto custa", "qual o preço", "é seguro", "é confiável"
  ];

  // Verifica se contém palavras-chave de dúvida
  const temDuvida = palavrasChaveDuvida.some(palavra => msgTrim.includes(palavra));

  // Se estiver esperando um número (1, 2 ou 3)
  const esperandoNumero = ["tipo", "certificado"].includes(etapaAtual);

  // E a mensagem NÃO é um número válido para a etapa
  const naoEhNumeroValido = esperandoNumero && !["1", "2", "3"].includes(msgTrim);

  // Se for uma dúvida explícita OU se a etapa espera um número e a resposta não é um número válido
  // E a mensagem não é vazia e tem mais de 1 caractere (para evitar que um "a" seja dúvida)
  return (temDuvida || naoEhNumeroValido) && msgTrim.length > 1;
}

// =====================================
// FUNÇÃO: RESPONDER DÚVIDA COM IA
// =====================================
async function responderDuvida(numeroCliente, mensagem, etapaAtual, conversa) {
  try {
    console.log(`\n🤖 [IA] Detectada dúvida. Consultando IA...`);

    // Monta o histórico para a IA
    let mensagens = conversa.historico || [];
    mensagens.push({
      role: "user",
      content: `Pergunta do cliente: "${mensagem}"\n\nEtapa atual: ${etapaAtual}\n\nResponda de forma curta e clara sobre certificados digitais, depois repita a pergunta da etapa atual.`
    });

    // ✅ ATUALIZADO: Captura o objeto completo da resposta da IA
    const resultadoIA = await gerarResposta(mensagens);

    // ✅ ATUALIZADO: Registra tokens usados com os valores reais
    tokenTracker.registrarUso(numeroCliente, resultadoIA.inputTokens, resultadoIA.outputTokens, config.iaProvider);

    console.log(`✅ [IA] Resposta gerada com sucesso`);

    // Adiciona a resposta ao histórico
    conversa.historico.push({
      role: "assistant",
      content: resultadoIA.texto // Adiciona apenas o texto ao histórico
    });

    return resultadoIA.texto; // Retorna apenas o texto
  } catch (err) {
    console.error("❌ Erro ao consultar IA para dúvida:", err.message);
    return `Desculpe, não consegui explicar no momento. Você pode tentar novamente ou escolher uma opção digitando 1, 2 ou 3.`;
  }
}

// =====================================
// FUNÇÃO PRINCIPAL: RESPONDER À MENSAGEM
// =====================================
async function responderIA(numeroCliente, mensagemNova) {
  try {
    const agora = Date.now();

    // Inicializa o estado da conversa se for a primeira interação
    if (!conversas.has(numeroCliente)) {
      conversas.set(numeroCliente, {
        historico: [{ role: "system", content: systemPrompt }],
        ultimaEtapa: "saudacao",
        ultimaInteracao: agora,
        dados: {}
      });
    }

    const conversa = conversas.get(numeroCliente);
    conversa.ultimaInteracao = agora;

    // Garante que conversa.dados existe
    if (!conversa.dados) {
      conversa.dados = {};
    }

    // Limpeza de conversas antigas
    for (const [key, conv] of conversas.entries()) {
      if (key === numeroCliente) continue;
      if (agora - (conv.ultimaInteracao || 0) > config.timeoutConversa) {
        conversas.delete(key);
      }
    }

    // Adiciona a nova mensagem ao histórico da conversa
    let mensagens = conversa.historico || [];
    mensagens.push({ role: "system", content: `Etapa atual: ${conversa.ultimaEtapa}` });
    mensagens.push({ role: "user", content: mensagemNova });

    // Limita o histórico para evitar estouro de tokens
    if (mensagens.length > config.maxHistorico) {
      mensagens = [mensagens[0], ...mensagens.slice(-15)];
    }
    conversa.historico = mensagens;

    const etapaAtual = conversa.ultimaEtapa || "saudacao";
    const msgTrim = mensagemNova.trim().toLowerCase();

    // ================= DETECTAR DÚVIDA =================
    if (ehDuvida(mensagemNova, etapaAtual)) {
      console.log(`\n❓ [DÚVIDA DETECTADA] Cliente: ${numeroCliente.split("@")[0]}`);
      console.log(`   Mensagem: ${mensagemNova}`);
      console.log(`   Etapa: ${etapaAtual}`);

      const respostaDuvida = await responderDuvida(numeroCliente, mensagemNova, etapaAtual, conversa);
      return respostaDuvida;
    }

    let respostaParaCliente = "Desculpe, tive um erro aqui 😕 Pode repetir?";
    let proximaEtapa = etapaAtual;

    // ================= LÓGICA DO FLUXO DE ATENDIMENTO =================
    switch (etapaAtual) {
      case "saudacao":
        const saudacoes = ["bom dia", "boa tarde", "boa noite", "olá", "oi", "e aí", "opa"];
        if (saudacoes.some(s => msgTrim.includes(s))) {
          respostaParaCliente = mensagensFixas.saudacao;
          proximaEtapa = "nome";
        } else {
          respostaParaCliente = mensagensFixas.saudacao;
        }
        break;

      case "nome":
        conversa.dados.nome = mensagemNova;
        respostaParaCliente = mensagensFixas.nome;
        proximaEtapa = "tipo";
        break;

      case "tipo":
        if (msgTrim === "1" || msgTrim.includes("física") || msgTrim.includes("pf")) {
          conversa.dados.tipoPessoa = "pf";
          respostaParaCliente = mensagensFixas.cpf;
          proximaEtapa = "cpf";
        } else if (msgTrim === "2" || msgTrim.includes("jurídica") || msgTrim.includes("pj")) {
          conversa.dados.tipoPessoa = "pj";
          respostaParaCliente = mensagensFixas.cnpj;
          proximaEtapa = "cnpj";
        } else {
          respostaParaCliente = "❌ Digite apenas 1 ou 2.";
          proximaEtapa = "tipo";
        }
        break;

      case "cpf":
        conversa.dados.cpf = mensagemNova;
        respostaParaCliente = mensagensFixas.certificado_pf;
        proximaEtapa = "certificado";
        break;

      case "cnpj":
        conversa.dados.cnpj = mensagemNova;
        respostaParaCliente = mensagensFixas.certificado_pj;
        proximaEtapa = "certificado";
        break;

      case "certificado": // ✅ RESTAURADO ESTE CASE
        if (["1", "2", "3"].includes(msgTrim)) {
          conversa.dados.certificado = msgTrim;
          respostaParaCliente = mensagensFixas.confirmacao;
          proximaEtapa = "confirmacao";
        } else {
          respostaParaCliente = "❌ Digite apenas 1, 2 ou 3.";
          respostaParaCliente += (conversa.dados.tipoPessoa === "pf" ? "\n" + mensagensFixas.certificado_pf : "\n" + mensagensFixas.certificado_pj);
          proximaEtapa = "certificado";
        }
        break;


     case "confirmacao":
        if (msgTrim.includes("sim") || msgTrim.includes("✅") || msgTrim === "1" || msgTrim.includes("yes")) {
          conversa.dados.confirmacao = true;
          respostaParaCliente = mensagensFixas.finalizado;
          proximaEtapa = "finalizado";

          // LOG DOS DADOS COLETADOS (no console do servidor)
          console.log(`\n📋 DADOS COLETADOS PARA ${numeroCliente.split("@")[0]}:`);
          console.log(`   Nome: ${conversa.dados.nome}`);
          console.log(`   Tipo: ${conversa.dados.tipoPessoa === "pf" ? "Pessoa Física" : "Pessoa Jurídica"}`);
          console.log(`   ${conversa.dados.tipoPessoa === "pf" ? "CPF" : "CNPJ"}: ${conversa.dados.tipoPessoa === "pf" ? conversa.dados.cpf : conversa.dados.cnpj}`);
          console.log(`   Certificado: ${conversa.dados.certificado}`);
          console.log(`   Confirmação: ${conversa.dados.confirmacao ? "Sim" : "Não"}`);
          console.log(`\n`);

          // ✅ CÓDIGO ATUALIZADO AQUI: Enviar os dados para o atendente
          const tipoPessoa = conversa.dados.tipoPessoa; // "pf" ou "pj"
          const certificadoEscolhido = conversa.dados.certificado; // "1", "2" ou "3"

          // Busca os detalhes do certificado
          const detalhes = detalhesCertificados[tipoPessoa] && detalhesCertificados[tipoPessoa][certificadoEscolhido];
          const nomeCertificado = detalhes ? detalhes.nome : "Não especificado";
          const precoCertificado = detalhes ? `R$ ${detalhes.preco.toFixed(2).replace('.', ',')}` : "Não especificado"; // Formata para R$

          const dadosParaAtendente = `
*🚨 NOVO PRÉ-CADASTRO - URGENTE! 🚨*

*Cliente:* ${conversa.dados.nome}
*Contato:* ${numeroCliente.split("@")[0]}

*Detalhes da Solicitação:*
*Tipo de Pessoa:* ${tipoPessoa === "pf" ? "Pessoa Física" : "Pessoa Jurídica"}
*${tipoPessoa === "pf" ? "CPF" : "CNPJ"}:* ${tipoPessoa === "pf" ? conversa.dados.cpf : conversa.dados.cnpj}
*Certificado Escolhido:* ${nomeCertificado}
*Valor:* ${precoCertificado}

*Status:* Confirmação de agendamento: ${conversa.dados.confirmacao ? "✅ SIM" : "❌ NÃO"}

*Aguardando seu contato, ${config.nomeAtendente}!*
          `;

          try {
            // ✅ ATUALIZADO: Obtém o JID do atendente
            const atendenteJid = await getJid(config.numeroAtendente);
            if (atendenteJid) {
              await client.sendMessage(atendenteJid, dadosParaAtendente);
              console.log(`✅ Dados enviados para o atendente ${config.nomeAtendente}`);
            } else {
              console.warn(`⚠️ Não foi possível resolver o JID do atendente (${config.numeroAtendente}). Mensagem não enviada.`);
            }
          } catch (sendError) {
            console.error(`❌ Erro ao enviar dados para o atendente: ${sendError.message}`);
          }
          // ✅ FIM DO CÓDIGO ATUALIZADO

        } else if (msgTrim.includes("não") || msgTrim.includes("❌") || msgTrim === "2" || msgTrim.includes("no")) {
          conversa.dados.confirmacao = false;
          respostaParaCliente = "Tudo bem! Se precisar, estou por aqui 😊";
          proximaEtapa = "finalizado";
        } else {
          respostaParaCliente = "❌ Digite apenas Sim ou Não.";
          proximaEtapa = "confirmacao";
        }
        break;

      case "finalizado":
        respostaParaCliente = "Obrigado por usar nosso serviço! 😊";
        proximaEtapa = "finalizado";
        break;

      default:
        respostaParaCliente = "Desculpe, não entendi. Podemos recomeçar? Digite 'Olá'.";
        proximaEtapa = "saudacao";
        break;
    }

    conversa.ultimaEtapa = proximaEtapa;

   // Log de uso de tokens (no console)
    const usoCliente = tokenTracker.obterUsoCliente(numeroCliente);
    if (usoCliente) {
      console.log(`\n📊 USO DE TOKENS - ${numeroCliente.split("@")[0]}`);
      console.log(`   Total: ${usoCliente.totalTokens} | Input: ${usoCliente.totalInputTokens} | Output: ${usoCliente.totalOutputTokens}`);
      console.log(`   Custo: R$ ${usoCliente.custoEstimado.toFixed(2)}\n`);

      // ✅ CÓDIGO ATUALIZADO AQUI: Enviar notificação para o desenvolvedor
      if (config.numeroDesenvolvedor) { // Verifica se o número do desenvolvedor está configurado
        const mensagemDesenvolvedor = `
*📊 USO DE TOKENS - ${config.nomeEmpresa}*
*Cliente:* ${conversa.dados.nome || numeroCliente.split("@")[0]}
*Total Tokens:* ${usoCliente.totalTokens}
*Input Tokens:* ${usoCliente.totalInputTokens}
*Output Tokens:* ${usoCliente.totalOutputTokens}
*Custo Estimado:* R$ ${usoCliente.custoEstimado.toFixed(4).replace('.', ',')}
*Etapa:* ${conversa.ultimaEtapa}
        `;
        try {
          // ✅ ATUALIZADO: Obtém o JID do desenvolvedor
          const devJid = await getJid(config.numeroDesenvolvedor);
          if (devJid) {
            await client.sendMessage(devJid, mensagemDesenvolvedor);
            console.log(`✅ Notificação de uso de tokens enviada para o desenvolvedor.`);
          } else {
            console.warn(`⚠️ Não foi possível resolver o JID do desenvolvedor (${config.numeroDesenvolvedor}). Notificação não enviada.`);
          }
        } catch (devNotifyError) {
          console.error(`❌ Erro ao enviar notificação para o desenvolvedor: ${devNotifyError.message}`);
        }
      }
    }

    return respostaParaCliente;


  } catch (err) {
    console.error("❌ Erro na responderIA:", err.message);
    return "Desculpe, tive um probleminha técnico 😕 Pode mandar novamente?";
  }
}

// =====================================
// PROCESSA MENSAGENS EM BUFFER (DEBOUNCE)
// =====================================
async function processarBuffer(numeroCliente) {
  if (!pendingBuffers.has(numeroCliente)) return;

  const mensagensAcumuladas = pendingBuffers.get(numeroCliente);
  if (mensagensAcumuladas.length === 0) return;

  const textoCombinado = mensagensAcumuladas.join("\n");

  console.log(`\n🚀 [BUFFER PROCESSANDO] ${numeroCliente.split("@")[0]}`);
  console.log(`   📨 ${mensagensAcumuladas.length} mensagens acumuladas`);
  console.log(`   📝 Texto: ${textoCombinado.substring(0, 100)}...`);

  try {
    const chat = await client.getChatById(numeroCliente);
    const resultadoResponderIA = await responderIA(numeroCliente, textoCombinado); // Renomeado para evitar conflito

    // ✅ CORREÇÃO AQUI: Extrair o texto da resposta
    let textoParaEnviar;
    if (typeof resultadoResponderIA === 'object' && resultadoResponderIA !== null && resultadoResponderIA.texto) {
      textoParaEnviar = resultadoResponderIA.texto;
    } else {
      // Se por algum motivo não for um objeto com .texto, assume que é a string direta
      textoParaEnviar = resultadoResponderIA;
    }

    console.log(`💡 [RESPOSTA] (${textoParaEnviar.length} caracteres)`);

    // Agora, 'textoParaEnviar' é garantidamente uma string, então .split() funcionará
    const partes = textoParaEnviar.split('\n\n').filter(p => p.trim() !== '');

    for (let i = 0; i < partes.length; i++) {
      await chat.sendStateTyping();
      await delay(1500 + Math.random() * 2000);
      await client.sendMessage(numeroCliente, partes[i].trim());
      console.log(`✅ [PARTE ${i+1}/${partes.length}] Enviada com sucesso`);
    }
  } catch (err) {
    console.error(`❌ [ERRO PROCESSAR]`, err.message);
    try {
      // Tenta enviar uma mensagem de erro genérica ao cliente
      await client.sendMessage(numeroCliente, "Opa, deu um erro técnico aqui 😅 Me manda de novo?");
    } catch (e) {
      console.error("Erro ao enviar mensagem de erro:", e.message);
    }
  }

  pendingBuffers.delete(numeroCliente);
  pendingTimers.delete(numeroCliente);
  console.log(`🧹 [BUFFER LIMPO]\n`);
}
// =====================================
// OUVE MENSAGENS RECEBIDAS
// =====================================
client.on("message", async (msg) => {
  try {
    if (msg.from.endsWith("@g.us") || msg.from.endsWith("@broadcast")) return;

    const texto = msg.body?.trim();
    if (!texto) return;

    const numeroCliente = msg.from;

    // ================= TRAVAMENTO QUANDO ATENDENTE RESPONDE =================
    if (msg.from === config.numeroAtendente) {
      chatsComAtendente.set(numeroCliente, true);
      console.log(`[MODO HUMANO] IA travada para ${numeroCliente.split("@")[0]}`);
      return;
    }

    if (chatsComAtendente.has(numeroCliente)) return;

    // ================= FILTRO ANTI-SPAM =================
    const textoLower = texto.toLowerCase();
    if (config.filtros.spam.some(p => textoLower.includes(p))) {
      console.log(`⚠️ [SPAM] Mensagem bloqueada: ${texto}`);
      return;
    }

    // ================= ANTI-REPETIÇÃO =================
    if (!conversas.has(numeroCliente)) {
      conversas.set(numeroCliente, { ultimaMensagem: "" });
    }
    const conversa = conversas.get(numeroCliente);

    if (texto === conversa.ultimaMensagem && texto.length > 5) {
      console.log(`⚠️ [REPETIÇÃO] Mensagem duplicada ignorada`);
      return;
    }
    conversa.ultimaMensagem = texto;

    // ================= GERENCIAMENTO DE BUFFER =================
    if (pendingTimers.has(numeroCliente)) {
      clearTimeout(pendingTimers.get(numeroCliente));
    }
    if (!pendingBuffers.has(numeroCliente)) {
      pendingBuffers.set(numeroCliente, []);
    }

    pendingBuffers.get(numeroCliente).push(texto);

    const timer = setTimeout(async () => {
      await processarBuffer(numeroCliente);
    }, config.debounceMs);

    pendingTimers.set(numeroCliente, timer);

  } catch (error) {
    console.error("❌ Erro no handler:", error.message);
  }
});

// =====================================
// OUTROS EVENTOS DO WHATSAPP-WEB.JS
// =====================================
client.on("message_edit", async (msg) => {
  console.log(`📝 Mensagem editada: ${msg.body}`);
});

client.on("message_revoke_everyone", async (msg) => {
  console.log(`🗑️ Mensagem deletada por: ${msg.from}`);
});

// =====================================
// INICIALIZAÇÃO DO BOT
// =====================================
console.log(`\n${"=".repeat(50)}`);
console.log(`🤖 Bot ${config.nomeEmpresa} iniciado`);
console.log(`📱 Aguardando conexão com WhatsApp...`);
console.log(`🔑 Modo: ${process.env.NODE_ENV || "development"}`);
console.log(`${"=".repeat(50)}\n`);

// =====================================
// TRATAMENTO DE ERROS GLOBAIS
// =====================================
process.on("unhandledRejection", (reason, promise) => {
  console.error("❌ Promessa rejeitada não tratada:", reason);
});

process.on("uncaughtException", (error) => {
  console.error("❌ Exceção não capturada:", error);
});

module.exports = { client, responderIA, conversas };