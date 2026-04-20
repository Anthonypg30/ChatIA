// iaService.js
// Serviço de integração com Groq API usando SDK oficial

const Groq = require("groq-sdk");

// Inicializa o cliente Groq uma única vez
const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

async function gerarResposta(mensagens) {
  try {
    // Valida se há mensagens
    if (!mensagens || mensagens.length === 0) {
      console.error("❌ Nenhuma mensagem fornecida para a IA");
      throw new Error("Mensagens vazias");
    }

    console.log(`🔄 [IA] Chamando Groq API...`);
    console.log(`   Modelo: llama-3.3-70b-versatile`);
    console.log(`   Mensagens: ${mensagens.length}`);

    // Faz a chamada à API Groq
    const chatCompletion = await groq.chat.completions.create({
      model: "llama-3.3-70b-versatile", // Modelo mais novo e poderoso
      messages: mensagens,
      temperature: 0.3, // Baixo para respostas mais consistentes
      max_tokens: 300, // Respostas curtas e diretas
      top_p: 0.9, // Ajuda na estabilidade
    });

    // Valida a resposta
    if (!chatCompletion.choices || chatCompletion.choices.length === 0) {
      console.error("❌ Resposta inválida da IA:", chatCompletion);
      throw new Error("Resposta vazia da IA");
    }

    const texto = chatCompletion.choices[0].message.content.trim();
    const tokens = chatCompletion.usage;

    console.log(`✅ [IA] Resposta recebida (${texto.length} caracteres)`);
    console.log(`   Input tokens: ${tokens.prompt_tokens} | Output tokens: ${tokens.completion_tokens}`);

    return {
      texto: texto,
      inputTokens: tokens.prompt_tokens,
      outputTokens: tokens.completion_tokens,
      totalTokens: tokens.total_tokens
    };

  } catch (err) {
    console.error("❌ Erro na Groq API:", err.message);

    // Log detalhado do erro
    if (err.status) {
      console.error(`   Status: ${err.status}`);
    }
    if (err.error) {
      console.error(`   Detalhes: ${JSON.stringify(err.error)}`);
    }

    // Retorna um objeto com erro em vez de lançar
    return {
      texto: "Desculpe, tive um probleminha técnico agora 😕 Pode mandar a mensagem de novo, por favor?",
      erro: true,
      mensagem: err.message
    };
  }
}

module.exports = { gerarResposta };