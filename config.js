// config.js
// Para cada novo cliente, altere apenas este arquivo

const config = {
  nomeEmpresa: "Carimbo Digital",
  nomeAtendente: "Francislene Melo",
  numeroAtendente: "553191853308@c.us",
 // numeroAtendente2: "5531876449148@c.us",

// ✅ NOVO: Número do desenvolvedor para notificações
  numeroDesenvolvedor: "553187644914@c.us", // <-- COLOQUE SEU NÚMERO AQUI (com 55DDD e @c.us)

  telefoneContato: "3077-9341",
  emailContato: "carimbocertdigital@gmail.com",

  precos: {
    pf: {
      a1: 150,
      a3_1ano: 165,
      a3_2anos: 195
    },
    pj: {
      a1: 190,
      a3_1ano: 200,
      a3_2anos: 260
    }
  },

  // Configuração da IA
  iaProvider: "groq",
  modeloIA: "llama-3.1-8b-instant",

  // Configuração Webhook (preparado para UAZAPI)
  usarWebhook: false,                    // mude para true quando quiser usar UAZAPI
  webhookUrl: "https://free.uazapi.com",
  instanceId: "5e929a4c-28dc-4623-8996-cbcf26fc9eaf",

  // Outras configurações
  debounceMs: 3000,
  timeoutConversa: 24 * 60 * 60 * 1000, // 24 horas
  maxHistorico: 20,

  // Filtros (mantendo aqui para simplicidade, mas poderiam ir para prompts.js se quisesse)
  filtros: {
    spam: ["kkkk", "kkk", "testando", "teste", "tchau", "bye"],
    permitirEmojis: false
  }
};

module.exports = config;
console.log("✅ config.js carregado com sucesso para", config.nomeEmpresa);