import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OmadaClient } from '../../src/omadaClient/index.js';
import { registerCreateSwitchLagTool } from '../../src/tools/createSwitchLag.js';
import * as loggerModule from '../../src/utils/logger.js';

describe('tools/createSwitchLag', () => {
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
            createSwitchLag: vi.fn(),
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

    it('registers the createSwitchLag tool', () => {
        registerCreateSwitchLagTool(mockServer, mockClient);
        expect(mockServer.registerTool).toHaveBeenCalledWith('createSwitchLag', expect.any(Object), expect.any(Function));
    });

    it('calls the client with the parsed arguments', async () => {
        const mockData = { ok: true };
        (mockClient.createSwitchLag as ReturnType<typeof vi.fn>).mockResolvedValue(mockData);
        registerCreateSwitchLagTool(mockServer, mockClient);
        const result = await toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', lagId: 1, ports: [1, 2], lagType: 3 }, { sessionId: 'test-session' });
        expect(mockClient.createSwitchLag).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 1, [1, 2], 3, undefined, undefined, undefined, undefined);
        expect(result).toEqual({
            content: [{ type: 'text', text: JSON.stringify(mockData, null, 2) }],
        });
    });

    it('passes siteId through', async () => {
        (mockClient.createSwitchLag as ReturnType<typeof vi.fn>).mockResolvedValue({});
        registerCreateSwitchLagTool(mockServer, mockClient);
        await toolHandler(
            { switchMac: 'AA-BB-CC-DD-EE-FF', lagId: 1, ports: [1, 2], lagType: 3, siteId: 'test-site' },
            { sessionId: 'test-session' }
        );
        expect(mockClient.createSwitchLag).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 1, [1, 2], 3, undefined, undefined, 'test-site', undefined);
    });

    it('propagates client errors', async () => {
        (mockClient.createSwitchLag as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('API error'));
        registerCreateSwitchLagTool(mockServer, mockClient);
        await expect(
            toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', lagId: 1, ports: [1, 2], lagType: 3 }, { sessionId: 'test-session' })
        ).rejects.toThrow('API error');
        expect(loggerModule.logger.error).toHaveBeenCalledWith('Tool failed', {
            tool: 'createSwitchLag',
            sessionId: 'test-session',
            error: 'API error',
        });
    });
});
