// tokenTracker.js
// Sistema para rastrear uso de tokens da IA

const fs = require("fs");
const path = require("path");

class TokenTracker {
  constructor() {
    this.dataFile = path.join(__dirname, "token_usage.json");
    this.loadData();
  }

  // Carrega dados de uso anterior
  loadData() {
    try {
      if (fs.existsSync(this.dataFile)) {
        const data = fs.readFileSync(this.dataFile, "utf-8");
        this.usage = JSON.parse(data);
      } else {
        this.usage = {};
      }
    } catch (err) {
      console.error("❌ Erro ao carregar token_usage.json:", err.message);
      this.usage = {};
    }
  }

  // Salva dados em arquivo
  saveData() {
    try {
      fs.writeFileSync(this.dataFile, JSON.stringify(this.usage, null, 2));
    } catch (err) {
      console.error("❌ Erro ao salvar token_usage.json:", err.message);
    }
  }

  // Registra uso de tokens para um cliente
  registrarUso(numeroCliente, inputTokens, outputTokens, modelo = "groq") {
    const agora = new Date().toISOString();
    const data = agora.split("T")[0]; // YYYY-MM-DD

    // Inicializa cliente se não existe
    if (!this.usage[numeroCliente]) {
      this.usage[numeroCliente] = {
        totalInputTokens: 0,
        totalOutputTokens: 0,
        totalTokens: 0,
        custoEstimado: 0,
        ultimaAtualizacao: agora,
        historico: []
      };
    }

    const cliente = this.usage[numeroCliente];

    // Atualiza totais
    cliente.totalInputTokens += inputTokens;
    cliente.totalOutputTokens += outputTokens;
    cliente.totalTokens += inputTokens + outputTokens;
    cliente.ultimaAtualizacao = agora;

    // Calcula custo estimado
    // Groq Free: R$0
    // Se usar OpenAI: $0.0005 por 1K input + $0.0015 por 1K output
    const custoInput = (inputTokens / 1000) * 0.0005 * 5.5; // Convertendo para R$
    const custoOutput = (outputTokens / 1000) * 0.0015 * 5.5;
    cliente.custoEstimado += custoInput + custoOutput;

    // Adiciona ao histórico
    cliente.historico.push({
      data: agora,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      modelo
    });

    // Mantém apenas os últimos 1000 registros
    if (cliente.historico.length > 1000) {
      cliente.historico = cliente.historico.slice(-1000);
    }

    this.saveData();
  }

  // Obtém uso total de um cliente
  obterUsoCliente(numeroCliente) {
    return this.usage[numeroCliente] || null;
  }

  // Obtém uso de todos os clientes
  obterTodosClientes() {
    return this.usage;
  }

  // Obtém uso do dia
  obterUsoDia(numeroCliente, data = null) {
    const dataAlvo = data || new Date().toISOString().split("T")[0];
    const cliente = this.usage[numeroCliente];

    if (!cliente) return null;

    const registrosDia = cliente.historico.filter(r => r.data.startsWith(dataAlvo));

    return {
      data: dataAlvo,
      inputTokens: registrosDia.reduce((sum, r) => sum + r.inputTokens, 0),
      outputTokens: registrosDia.reduce((sum, r) => sum + r.outputTokens, 0),
      totalTokens: registrosDia.reduce((sum, r) => sum + r.totalTokens, 0),
      registros: registrosDia.length
    };
  }

  // Obtém uso do mês
  obterUsoMes(numeroCliente, mes = null) {
    const agora = new Date();
    const mesAlvo = mes || `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, "0")}`;
    const cliente = this.usage[numeroCliente];

    if (!cliente) return null;

    const registrosMes = cliente.historico.filter(r => r.data.startsWith(mesAlvo));

    return {
      mes: mesAlvo,
      inputTokens: registrosMes.reduce((sum, r) => sum + r.inputTokens, 0),
      outputTokens: registrosMes.reduce((sum, r) => sum + r.outputTokens, 0),
      totalTokens: registrosMes.reduce((sum, r) => sum + r.totalTokens, 0),
      registros: registrosMes.length
    };
  }

  // Gera relatório completo
  gerarRelatorio(numeroCliente) {
    const cliente = this.obterUsoCliente(numeroCliente);

    if (!cliente) {
      return {
        erro: "Cliente não encontrado",
        numeroCliente
      };
    }

    const mesAtual = new Date().toISOString().split("T")[0].slice(0, 7);
    const usoMes = this.obterUsoMes(numeroCliente, mesAtual);

    return {
      numeroCliente,
      nomeCliente: numeroCliente.split("@")[0],
      resumoTotal: {
        totalInputTokens: cliente.totalInputTokens,
        totalOutputTokens: cliente.totalOutputTokens,
        totalTokens: cliente.totalTokens,
        custoEstimado: `R$ ${cliente.custoEstimado.toFixed(2)}`
      },
      resumoMes: {
        mes: mesAtual,
        inputTokens: usoMes.inputTokens,
        outputTokens: usoMes.outputTokens,
        totalTokens: usoMes.totalTokens,
        custoEstimado: `R$ ${((usoMes.inputTokens / 1000) * 0.0005 * 5.5 + (usoMes.outputTokens / 1000) * 0.0015 * 5.5).toFixed(2)}`
      },
      ultimaAtualizacao: cliente.ultimaAtualizacao
    };
  }

  // Reseta uso de um cliente
  resetarCliente(numeroCliente) {
    if (this.usage[numeroCliente]) {
      delete this.usage[numeroCliente];
      this.saveData();
      return true;
    }
    return false;
  }

  // Reseta todos os dados
  resetarTudo() {
    this.usage = {};
    this.saveData();
  }
}

module.exports = new TokenTracker();