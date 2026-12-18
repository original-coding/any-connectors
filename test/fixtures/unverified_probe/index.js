import { defineApiKeyProviderExecutors } from "@oomol-lab/open-connector/provider";

const action = {
  id: "unverified_probe.whoami",
  service: "unverified_probe",
  name: "whoami",
  description: "Report whether an API key was provided.",
  operationType: "read",
  requiredScopes: [],
  providerPermissions: [],
  inputSchema: { type: "object", properties: {}, required: [], additionalProperties: false },
  outputSchema: {
    type: "object",
    properties: { hasKey: { type: "boolean" } },
    required: ["hasKey"],
    additionalProperties: false,
  },
};

export const provider = {
  definition: {
    service: "unverified_probe",
    displayName: "Unverified Probe",
    description: "Unverified probe for onboarding tests.",
    categories: ["Test"],
    authTypes: ["api_key"],
    auth: [{
      type: "api_key",
      label: "Probe API Key",
      placeholder: "probe-key",
      description: "Probe API key; docs at https://docs.example.test/unverified-probe",
    }],
    actions: [action],
  },
  load: async () => ({
    executors: defineApiKeyProviderExecutors("unverified_probe", {
      whoami(input, context) {
        return { hasKey: Boolean(context.apiKey) };
      },
    }),
  }),
};
