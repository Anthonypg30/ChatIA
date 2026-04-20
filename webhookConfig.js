// webhookConfig.js - Preparado para futuro uso com UAZAPI ou Evolution API
const config = require("./config");
const axios = require("axios");

const webhookConfig = {
  enabled: config.usarWebhook,

  async sendMessage(to, text) {
    if (!this.enabled) return false;

    try {
      await axios.post(config.webhookUrl, {
        instanceId: config.instanceId,
        to: to,
        message: text
      });
      console.log(`[WEBHOOK] Mensagem enviada para ${to}`);
      return true;
    } catch (error) {
      console.error("[WEBHOOK] Erro ao enviar mensagem:", error.message);
      return false;
    }
  }
};

module.exports = webhookConfig;