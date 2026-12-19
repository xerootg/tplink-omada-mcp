import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import type { OmadaClient } from '../omadaClient/index.js';
import { deviceMacSchema, siteInputSchema, toToolResult, wrapToolHandler } from '../server/common.js';

const inputSchema = siteInputSchema
    .extend({
        switchMac: deviceMacSchema.describe('MAC address of the switch (e.g. "AA-BB-CC-DD-EE-FF"). Use listDevices to find switch MACs.'),
    })
    .required({ switchMac: true });

export function registerGetSwitchDetailTool(server: McpServer, client: OmadaClient): void {
    server.registerTool(
        'getSwitchDetail',
        {
            description:
                'Fetch full configuration and status for a specific switch: model, firmware, CPU/memory, per-port configuration (profile, PoE mode, LAG membership), VLAN config, and STP status. Port link state (up/down, speed) is NOT in the OpenAPI; use omada-exporter metrics in Prometheus for that. Use listDevices to get the switchMac.',
            inputSchema: inputSchema.shape,
        },
        wrapToolHandler('getSwitchDetail', async ({ switchMac, siteId, customHeaders }) =>
            toToolResult(await client.getSwitchDetail(switchMac, siteId, customHeaders))
        )
    );
}
