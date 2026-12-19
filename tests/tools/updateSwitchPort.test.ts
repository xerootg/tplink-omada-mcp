import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OmadaClient } from '../../src/omadaClient/index.js';
import { registerUpdateSwitchPortTool } from '../../src/tools/updateSwitchPort.js';
import * as loggerModule from '../../src/utils/logger.js';

describe('tools/updateSwitchPort', () => {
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
            updateSwitchPort: vi.fn(),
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

    it('registers the updateSwitchPort tool', () => {
        registerUpdateSwitchPortTool(mockServer, mockClient);
        expect(mockServer.registerTool).toHaveBeenCalledWith('updateSwitchPort', expect.any(Object), expect.any(Function));
    });

    it('calls the client with the parsed arguments', async () => {
        const mockData = { ok: true };
        (mockClient.updateSwitchPort as ReturnType<typeof vi.fn>).mockResolvedValue(mockData);
        registerUpdateSwitchPortTool(mockServer, mockClient);
        const result = await toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', port: 5, settings: { name: 'uplink' } }, { sessionId: 'test-session' });
        expect(mockClient.updateSwitchPort).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 5, { name: 'uplink' }, undefined, undefined);
        expect(result).toEqual({
            content: [{ type: 'text', text: JSON.stringify(mockData, null, 2) }],
        });
    });

    it('passes siteId through', async () => {
        (mockClient.updateSwitchPort as ReturnType<typeof vi.fn>).mockResolvedValue({});
        registerUpdateSwitchPortTool(mockServer, mockClient);
        await toolHandler(
            { switchMac: 'AA-BB-CC-DD-EE-FF', port: 5, settings: { name: 'uplink' }, siteId: 'test-site' },
            { sessionId: 'test-session' }
        );
        expect(mockClient.updateSwitchPort).toHaveBeenCalledWith('AA-BB-CC-DD-EE-FF', 5, { name: 'uplink' }, 'test-site', undefined);
    });

    it('propagates client errors', async () => {
        (mockClient.updateSwitchPort as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('API error'));
        registerUpdateSwitchPortTool(mockServer, mockClient);
        await expect(
            toolHandler({ switchMac: 'AA-BB-CC-DD-EE-FF', port: 5, settings: { name: 'uplink' } }, { sessionId: 'test-session' })
        ).rejects.toThrow('API error');
        expect(loggerModule.logger.error).toHaveBeenCalledWith('Tool failed', {
            tool: 'updateSwitchPort',
            sessionId: 'test-session',
            error: 'API error',
        });
    });
});
