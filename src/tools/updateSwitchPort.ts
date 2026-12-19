import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import type { OmadaClient } from '../omadaClient/index.js';
import { deviceMacSchema, siteInputSchema, toToolResult, wrapToolHandler } from '../server/common.js';

const switchMacField = deviceMacSchema.describe('MAC address of the switch (e.g. "AA-BB-CC-DD-EE-FF"). Use listDevices to find switch MACs.');
const portField = z.number().int().min(1).describe('Switch port number (1-based, as shown in the controller UI).');

const settingsSchema = z
    .object({
        name: z.string().min(1).optional().describe('Port name/label.'),
        profileId: z.string().min(1).optional().describe('Switch port profile ID (see getLanProfileList).'),
        profileOverrideEnable: z.boolean().optional().describe('Override the profile with the per-port fields below. Defaults to true.'),
        operation: z.enum(['switching', 'mirroring', 'aggregating']).optional().describe('Port operation mode. Lower-case only.'),
        linkSpeed: z.number().int().min(0).max(6).optional().describe('0 auto, 1 10M, 2 100M, 3 1000M, 4 2.5G, 5 10G, 6 5G.'),
        duplex: z.number().int().min(0).max(2).optional().describe('0 auto, 1 half, 2 full.'),
        poe: z.number().int().min(0).max(1).optional().describe('0 off, 1 on (802.3af/at).'),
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
        port: portField,
        settings: settingsSchema.describe('Fields to change on the port (OswPortSettingOpenApiVO subset). At least one field is required.'),
    })
    .required({ switchMac: true, port: true, settings: true });

export function registerUpdateSwitchPortTool(server: McpServer, client: OmadaClient): void {
    server.registerTool(
        'updateSwitchPort',
        {
            description:
                "Change one switch port's configuration (PATCH ports/{port}): name, profile, speed/duplex, PoE, EEE, flow control, STP, loopback detection, isolation, LLDP-MED. " +
                'profileOverrideEnable is sent as true unless you set it. Fails with -39760 on LAG member ports (delete the LAG first). Route verified live on controller 6.1; it is not in the published OpenAPI spec.',
            inputSchema: inputSchema.shape,
        },
        wrapToolHandler('updateSwitchPort', async ({ switchMac, port, settings, siteId, customHeaders }) =>
            toToolResult(await client.updateSwitchPort(switchMac, port, settings, siteId, customHeaders))
        )
    );
}
