import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import type { OmadaClient } from '../omadaClient/index.js';
import { deviceMacSchema, siteInputSchema, toToolResult, wrapToolHandler } from '../server/common.js';

const switchMacField = deviceMacSchema.describe('MAC address of the switch (e.g. "AA-BB-CC-DD-EE-FF"). Use listDevices to find switch MACs.');

const inputSchema = siteInputSchema.extend({ switchMac: switchMacField }).required({ switchMac: true });

export function registerGetSwitchPortsTool(server: McpServer, client: OmadaClient): void {
    server.registerTool(
        'getSwitchPorts',
        {
            description:
                "List a switch's port configuration with a summary of LAG member ports and administratively disabled ports. " +
                'LAG members cannot be enabled/disabled or reconfigured individually; delete the LAG first (deleteSwitchLag). ' +
                'Live link state (up/down, speed, counters) is not exposed by the Omada OpenAPI; read it from omada-exporter metrics in Prometheus.',
            inputSchema: inputSchema.shape,
        },
        wrapToolHandler('getSwitchPorts', async ({ switchMac, siteId, customHeaders }) =>
            toToolResult(await client.getSwitchPorts(switchMac, siteId, customHeaders))
        )
    );
}
