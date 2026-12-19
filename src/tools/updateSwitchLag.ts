import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import type { OmadaClient } from '../omadaClient/index.js';
import { deviceMacSchema, siteInputSchema, toToolResult, wrapToolHandler } from '../server/common.js';

const switchMacField = deviceMacSchema.describe('MAC address of the switch (e.g. "AA-BB-CC-DD-EE-FF"). Use listDevices to find switch MACs.');

const settingsSchema = z
    .object({
        name: z.string().min(1).optional(),
        profileId: z.string().min(1).optional().describe('Switch port profile ID (see getLanProfileList).'),
        profileOverrideEnable: z.boolean().optional().describe('Defaults to true.'),
        linkSpeed: z.number().int().min(0).max(6).optional().describe('0 auto, 1 10M, 2 100M, 3 1000M, 4 2.5G, 5 10G, 6 5G.'),
        duplex: z.number().int().min(0).max(2).optional().describe('0 auto, 1 half, 2 full.'),
        eeeEnable: z.boolean().optional(),
        flowControlEnable: z.boolean().optional(),
        spanningTreeEnable: z.boolean().optional(),
        loopbackDetectEnable: z.boolean().optional(),
        portIsolationEnable: z.boolean().optional(),
        lldpMedEnable: z.boolean().optional(),
    })
    .passthrough();

const inputSchema = siteInputSchema
    .extend({
        switchMac: switchMacField,
        lagId: z.number().int().min(1).describe('LAG number as shown in the controller UI (e.g. 1 for "LAG 1").'),
        settings: settingsSchema.describe('Fields to change on the LAG (OswStackMemberLagOpenApiVO subset). At least one field is required.'),
    })
    .required({ switchMac: true, lagId: true, settings: true });

export function registerUpdateSwitchLagTool(server: McpServer, client: OmadaClient): void {
    server.registerTool(
        'updateSwitchLag',
        {
            description:
                "Change a LAG's own settings on a standalone switch (PATCH lags/{lagId}): name, profile, speed/duplex, EEE, flow control, STP, loopback detection, isolation, LLDP-MED. " +
                'Membership cannot be changed here; use deleteSwitchLag then createSwitchLag. The OpenAPI has no LAG list for standalone switches, so take the lagId from the controller UI. Route verified live on controller 6.1.',
            inputSchema: inputSchema.shape,
        },
        wrapToolHandler('updateSwitchLag', async ({ switchMac, lagId, settings, siteId, customHeaders }) =>
            toToolResult(await client.updateSwitchLag(switchMac, lagId, settings, siteId, customHeaders))
        )
    );
}
