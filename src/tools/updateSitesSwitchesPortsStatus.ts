import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import type { OmadaClient } from '../omadaClient/index.js';
import { deviceMacSchema, siteInputSchema, toToolResult, wrapToolHandler } from '../server/common.js';

const switchMacField = deviceMacSchema.describe('MAC address of the switch (e.g. "AA-BB-CC-DD-EE-FF"). Use listDevices to find switch MACs.');
const portField = z.number().int().min(1).describe('Switch port number (1-based, as shown in the controller UI).');

const inputSchema = siteInputSchema
    .extend({
        switchMac: switchMacField,
        port: portField,
        enabled: z.boolean().describe('true to enable the port, false to administratively disable it.'),
    })
    .required({ switchMac: true, port: true, enabled: true });

export function registerUpdateSitesSwitchesPortsStatusTool(server: McpServer, client: OmadaClient): void {
    server.registerTool(
        'updateSitesSwitchesPortsStatus',
        {
            description:
                'Enable or disable one switch port (PUT ports/{port}/status). Fails with controller error -39738 on LAG member ports; ' +
                'use getSwitchPorts to check lagMemberPorts first. Disabling an uplink port can cut off the controller or this MCP server.',
            inputSchema: inputSchema.shape,
        },
        wrapToolHandler('updateSitesSwitchesPortsStatus', async ({ switchMac, port, enabled, siteId, customHeaders }) =>
            toToolResult(await client.setSwitchPortStatus(switchMac, port, enabled, siteId, customHeaders))
        )
    );
}
