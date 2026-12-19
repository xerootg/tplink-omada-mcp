import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OmadaClient } from '../../src/omadaClient/index.js';
import { registerUpdateSitesSwitchesPortsStatusTool } from '../../src/tools/updateSitesSwitchesPortsStatus.js';
import * as loggerModule from '../../src/utils/logger.js';

describe('tools/updateSitesSwitchesPortsStatus', () => {
    let mockServer: McpServer;
    let mockClient: OmadaClient;
    let toolHandler: (args: unknown, extra: { sessionId?: string }) => Promise<unknown>;

    beforeEach(() => {
        mockServer = {
            registerTool: vi.fn((_name, _schema, handler) => {
                toolHandler = handler;
            }),
        } as unknown as McpServer;

        mockClient = {
            setSwitchPortStatus: vi.fn(),
        } as unknown as OmadaClient;

        vi.spyOn(loggerModule.logger, 'info').mockImplementation(() => {
            // Mock implementation
        });
        vi.spyOn(loggerModule.logger, 'error').mockImplementation(() => {
            // Mock implementation
        });
    });

    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('registers the updateSitesSwitchesPortsStatus tool', () => {
        registerUpdateSitesSwitchesPortsStatusTool(mockServer, mockClient);
        expect(mockServer.registerTool).toHaveBeenCalledWith('updateSitesSwitchesPortsStatus', expect.any(Object), expect.any(Function));
    });

    it('calls the client with the parsed arguments', async () => {
        const mockData = { ok: true };
        (mockClient.setSwitchPortStatus as ReturnType<typeof vi.fn>).mockResolvedValue(mockData);
        registerUpdateSitesSwitchesPortsStatusTool(mockServer, mockClient);
        const result = await toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', port: 5, enabled: false }, { sessionId: 'test-session' });
        expect(mockClient.setSwitchPortStatus).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 5, false, undefined, undefined);
        expect(result).toEqual({
            content: [{ type: 'text', text: JSON.stringify(mockData, null, 2) }],
        });
    });

    it('passes siteId through', async () => {
        (mockClient.setSwitchPortStatus as ReturnType<typeof vi.fn>).mockResolvedValue({});
        registerUpdateSitesSwitchesPortsStatusTool(mockServer, mockClient);
        await toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', port: 5, enabled: false, siteId: 'test-site' }, { sessionId: 'test-session' });
        expect(mockClient.setSwitchPortStatus).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 5, false, 'test-site', undefined);
    });

    it('propagates client errors', async () => {
        (mockClient.setSwitchPortStatus as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('API error'));
        registerUpdateSitesSwitchesPortsStatusTool(mockServer, mockClient);
        await expect(toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', port: 5, enabled: false }, { sessionId: 'test-session' })).rejects.toThrow(
            'API error'
        );
        expect(loggerModule.logger.error).toHaveBeenCalledWith('Tool failed', {
            tool: 'updateSitesSwitchesPortsStatus',
            sessionId: 'test-session',
            error: 'API error',
        });
    });
});
