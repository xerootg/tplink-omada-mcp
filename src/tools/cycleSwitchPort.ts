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
        downSeconds: z
            .number()
            .min(0)
            .max(60)
            .default(5)
            .describe('How long to keep the port disabled before re-enabling it (0-60 seconds, default 5).'),
    })
    .required({ switchMac: true, port: true });

export function registerCycleSwitchPortTool(server: McpServer, client: OmadaClient): void {
    server.registerTool(
        'cycleSwitchPort',
        {
            description:
                'Bounce one switch port: disable it, wait downSeconds, enable it again. Forces the attached device to renegotiate the link and ' +
                'request a new DHCP lease. Not allowed on LAG member ports (see getSwitchPorts). Never cycle the port that carries the controller or this server.',
            inputSchema: inputSchema.shape,
        },
        wrapToolHandler('cycleSwitchPort', async ({ switchMac, port, downSeconds, siteId, customHeaders }) =>
            toToolResult(await client.cycleSwitchPort(switchMac, port, downSeconds, siteId, customHeaders))
        )
    );
}
