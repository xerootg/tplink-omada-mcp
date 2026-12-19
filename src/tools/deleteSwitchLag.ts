import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import type { OmadaClient } from '../omadaClient/index.js';
import { deviceMacSchema, siteInputSchema, toToolResult, wrapToolHandler } from '../server/common.js';

const switchMacField = deviceMacSchema.describe('MAC address of the switch (e.g. "AA-BB-CC-DD-EE-FF"). Use listDevices to find switch MACs.');

const inputSchema = siteInputSchema
    .extend({
        switchMac: switchMacField,
        lagId: z
            .number()
            .int()
            .min(1)
            .describe(
                'LAG number as shown in the controller UI (e.g. 1 for "LAG 1"). Verify it in the UI first: the OpenAPI cannot list LAGs on standalone switches.'
            ),
    })
    .required({ switchMac: true, lagId: true });

export function registerDeleteSwitchLagTool(server: McpServer, client: OmadaClient): void {
    server.registerTool(
        'deleteSwitchLag',
        {
            description:
                'Dissolve a Link Aggregation Group on a standalone switch (DELETE lags/{lagId}). Member ports become ordinary ports again. Reads the port list before and after and fails if no port was freed (wrong lagId). ' +
                'Destructive: deleting the LAG that carries an uplink drops that link. Confirm the lagId against the controller UI before calling.',
            inputSchema: inputSchema.shape,
        },
        wrapToolHandler('deleteSwitchLag', async ({ switchMac, lagId, siteId, customHeaders }) =>
            toToolResult(await client.deleteSwitchLag(switchMac, lagId, siteId, customHeaders))
        )
    );
}
