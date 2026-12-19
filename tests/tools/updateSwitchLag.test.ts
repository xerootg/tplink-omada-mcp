import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OmadaClient } from '../../src/omadaClient/index.js';
import { registerUpdateSwitchLagTool } from '../../src/tools/updateSwitchLag.js';
import * as loggerModule from '../../src/utils/logger.js';

describe('tools/updateSwitchLag', () => {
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
            updateSwitchLag: vi.fn(),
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

    it('registers the updateSwitchLag tool', () => {
        registerUpdateSwitchLagTool(mockServer, mockClient);
        expect(mockServer.registerTool).toHaveBeenCalledWith('updateSwitchLag', expect.any(Object), expect.any(Function));
    });

    it('calls the client with the parsed arguments', async () => {
        const mockData = { ok: true };
        (mockClient.updateSwitchLag as ReturnType<typeof vi.fn>).mockResolvedValue(mockData);
        registerUpdateSwitchLagTool(mockServer, mockClient);
        const result = await toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', lagId: 1, settings: { name: 'trunk' } }, { sessionId: 'test-session' });
        expect(mockClient.updateSwitchLag).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 1, { name: 'trunk' }, undefined, undefined);
        expect(result).toEqual({
            content: [{ type: 'text', text: JSON.stringify(mockData, null, 2) }],
        });
    });

    it('passes siteId through', async () => {
        (mockClient.updateSwitchLag as ReturnType<typeof vi.fn>).mockResolvedValue({});
        registerUpdateSwitchLagTool(mockServer, mockClient);
        await toolHandler(
            { switchMac: 'AA-BB-CC-DD-EE-FF', lagId: 1, settings: { name: 'trunk' }, siteId: 'test-site' },
            { sessionId: 'test-session' }
        );
        expect(mockClient.updateSwitchLag).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 1, { name: 'trunk' }, 'test-site', undefined);
    });

    it('propagates client errors', async () => {
        (mockClient.updateSwitchLag as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('API error'));
        registerUpdateSwitchLagTool(mockServer, mockClient);
        await expect(
            toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', lagId: 1, settings: { name: 'trunk' } }, { sessionId: 'test-session' })
        ).rejects.toThrow('API error');
        expect(loggerModule.logger.error).toHaveBeenCalledWith('Tool failed', {
            tool: 'updateSwitchLag',
            sessionId: 'test-session',
            error: 'API error',
        });
    });
});
