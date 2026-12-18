const action = {
  id: "oauth_probe.whoami",
  service: "oauth_probe",
  name: "whoami",
  description: "Report the OAuth probe identity.",
  operationType: "read",
  requiredScopes: ["read"],
  providerPermissions: [],
  inputSchema: {
    type: "object",
    properties: { message: { type: "string", description: "Message to echo." } },
    required: [],
    additionalProperties: false,
  },
  outputSchema: {
    type: "object",
    properties: { ok: { type: "boolean" } },
    required: ["ok"],
    additionalProperties: false,
  },
};

export const provider = {
  definition: {
    service: "oauth_probe",
    displayName: "OAuth Probe",
    description: "OAuth Probe 用于验证 OAuth 引导展示，注册说明见 https://docs.example.test/oauth-probe/register 。",
    categories: ["Test"],
    authTypes: ["oauth2"],
    auth: [{
      type: "oauth2",
      authorizationUrl: "https://auth.example.test/authorize",
      tokenUrl: "https://auth.example.test/token",
      scopes: ["read"],
      requiredScopes: ["read"],
      authorizationOptions: [
        { id: "extra", label: "扩展权限", description: "额外访问测试数据。", risk: "sensitive" },
      ],
      tokenEndpointAuthMethod: "client_secret_post",
      description: "OAuth Probe 授权说明见 https://docs.example.test/oauth-probe/auth 。",
      clientConfigFields: [{
        key: "workspace",
        label: "工作区 ID",
        inputType: "text",
        required: false,
        description: "可选的工作区标识，获取方式见 https://docs.example.test/oauth-probe/workspace?source=console&lang=zh 。",
      }, {
        key: "signingSecret",
        label: "签名密钥",
        inputType: "password",
        required: false,
        secret: true,
        location: "secretExtra",
        description: "可选的签名密钥，仅用于验证 secretExtra 不回显与保留语义。",
      }],
      clientSetup: {
        docsUrl: "https://docs.example.test/oauth-probe/register",
        steps: [
          "打开 Provider 控制台并创建 OAuth 应用。",
          "把控制台显示的回调地址登记到应用中。",
        ],
      },
    }],
    actions: [action],
  },
  load: async () => ({
    executors: {
      "oauth_probe.whoami": async (input) => ({ ok: true, output: { ok: true, message: input.message ?? "" } }),
    },
  }),
};
