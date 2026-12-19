import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import type { OmadaClient } from '../omadaClient/index.js';
import { deviceMacSchema, siteInputSchema, toToolResult, wrapToolHandler } from '../server/common.js';

const switchMacField = deviceMacSchema.describe('MAC address of the switch (e.g. "AA-BB-CC-DD-EE-FF"). Use listDevices to find switch MACs.');
const portField = z.number().int().min(1).describe('Switch port number (1-based, as shown in the controller UI).');

const inputSchema = siteInputSchema
    .extend({
        switchMac: switchMacField,
        lagId: z
            .number()
            .int()
            .min(1)
            .describe('LAG number as shown in the controller UI (e.g. 1 for "LAG 1"). Must not already exist on this switch.'),
        ports: z.array(portField).min(2).describe('Member port numbers (at least two, none already in a LAG).'),
        lagType: z.number().int().min(1).max(4).default(3).describe('1 static, 2 LACP, 3 LACP active (default), 4 LACP passive.'),
        profileId: z.string().min(1).optional().describe("Port profile for the LAG. Defaults to the first member port's current profile."),
        name: z.string().min(1).optional().describe("Name for the LAG/first port. Defaults to the first port's current name."),
    })
    .required({ switchMac: true, lagId: true, ports: true });

export function registerCreateSwitchLagTool(server: McpServer, client: OmadaClient): void {
    server.registerTool(
        'createSwitchLag',
        {
            description:
                'Create a Link Aggregation Group on a standalone switch by patching the first member port with operation "aggregating" and lagSetting {lagId, ports, lagType}. ' +
                'Refuses if any port is already a LAG member. Re-reads the switch afterwards and reports applied=true only when every member shows lagPort. ' +
                'Mis-grouping an uplink port can take the switch off the network. Route verified live on controller 6.1; not in the published OpenAPI spec.',
            inputSchema: inputSchema.shape,
        },
        wrapToolHandler('createSwitchLag', async ({ switchMac, lagId, ports, lagType, profileId, name, siteId, customHeaders }) =>
            toToolResult(await client.createSwitchLag(switchMac, lagId, ports, lagType, profileId, name, siteId, customHeaders))
        )
    );
}
