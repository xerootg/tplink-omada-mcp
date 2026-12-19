import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestHandler } from '../../src/omadaClient/request.js';
import type { SiteOperations } from '../../src/omadaClient/site.js';
import { LAG_TYPES, LINK_STATE_NOTE, SwitchPortOperations } from '../../src/omadaClient/switchPorts.js';

const MAC = 'AA-BB-CC-DD-EE-FF';
const BASE = `/api/sites/default-site/switches/${MAC}`;

function detail(ports: Array<Record<string, unknown>>) {
    return { errorCode: 0, msg: 'Success.', result: { mac: MAC, portList: ports } };
}

describe('omadaClient/switchPorts', () => {
    let mockRequest: RequestHandler;
    let mockSite: SiteOperations;
    let sleep: ReturnType<typeof vi.fn>;
    let ops: SwitchPortOperations;

    beforeEach(() => {
        mockRequest = {
            get: vi.fn(),
            put: vi.fn(),
            patch: vi.fn(),
            delete: vi.fn(),
            ensureSuccess: vi.fn((response) => response.result),
        } as unknown as RequestHandler;
        mockSite = {
            resolveSiteId: vi.fn((siteId) => siteId ?? 'default-site'),
        } as unknown as SiteOperations;
        sleep = vi.fn().mockResolvedValue(undefined);
        ops = new SwitchPortOperations(mockRequest, mockSite, (path) => `/api${path}`, sleep);
    });

    describe('getSwitchPorts', () => {
        it('summarises LAG members and disabled ports', async () => {
            (mockRequest.get as ReturnType<typeof vi.fn>).mockResolvedValue(
                detail([
                    { port: 1, lagPort: true, status: 1 },
                    { port: 2, lagPort: false, status: 0 },
                    { port: 3, status: 1 },
                ])
            );
            const result = await ops.getSwitchPorts(MAC);
            expect(mockRequest.get).toHaveBeenCalledWith(BASE, undefined, undefined);
            expect(result.portCount).toBe(3);
            expect(result.lagMemberPorts).toEqual([1]);
            expect(result.disabledPorts).toEqual([2]);
            expect(result.note).toBe(LINK_STATE_NOTE);
        });

        it('handles a missing portList and resolves the site', async () => {
            (mockRequest.get as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: {} });
            const result = await ops.getSwitchPorts(MAC, 'site-x', { 'X-Test': '1' });
            expect(mockRequest.get).toHaveBeenCalledWith(`/api/sites/site-x/switches/${MAC}`, undefined, { 'X-Test': '1' });
            expect(result.ports).toEqual([]);
        });

        it('rejects an empty switchMac', async () => {
            await expect(ops.getSwitchPorts('')).rejects.toThrow('switchMac');
        });
    });

    describe('setSwitchPortStatus', () => {
        it('PUTs status 1 to enable', async () => {
            (mockRequest.put as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: null });
            await ops.setSwitchPortStatus(MAC, 5, true);
            expect(mockRequest.put).toHaveBeenCalledWith(`${BASE}/ports/5/status`, { status: 1 }, undefined);
        });

        it('PUTs status 0 to disable', async () => {
            (mockRequest.put as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: null });
            await ops.setSwitchPortStatus(MAC, 5, false);
            expect(mockRequest.put).toHaveBeenCalledWith(`${BASE}/ports/5/status`, { status: 0 }, undefined);
        });

        it('rejects invalid port numbers', async () => {
            await expect(ops.setSwitchPortStatus(MAC, 0, true)).rejects.toThrow('port');
            await expect(ops.setSwitchPortStatus(MAC, 1.5, true)).rejects.toThrow('port');
            expect(mockRequest.put).not.toHaveBeenCalled();
        });
    });

    describe('cycleSwitchPort', () => {
        it('disables, waits, then enables', async () => {
            (mockRequest.put as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: 'ok' });
            const result = await ops.cycleSwitchPort(MAC, 5, 2);
            expect((mockRequest.put as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[1])).toEqual([{ status: 0 }, { status: 1 }]);
            expect(sleep).toHaveBeenCalledWith(2000);
            expect(result).toEqual({ port: 5, downSeconds: 2, down: 'ok', up: 'ok' });
        });

        it('uses the default wait', async () => {
            (mockRequest.put as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: null });
            await ops.cycleSwitchPort(MAC, 5);
            expect(sleep).toHaveBeenCalledWith(5000);
        });

        it('retries the re-enable once and succeeds', async () => {
            (mockRequest.put as ReturnType<typeof vi.fn>)
                .mockResolvedValueOnce({ errorCode: 0, result: 'down' })
                .mockRejectedValueOnce(new Error('timeout'))
                .mockResolvedValueOnce({ errorCode: 0, result: 'up' });
            const result = await ops.cycleSwitchPort(MAC, 5, 1);
            expect(mockRequest.put).toHaveBeenCalledTimes(3);
            expect(result.up).toBe('up');
        });

        it('fails loudly when the port cannot be re-enabled', async () => {
            (mockRequest.put as ReturnType<typeof vi.fn>)
                .mockResolvedValueOnce({ errorCode: 0, result: 'down' })
                .mockRejectedValueOnce(new Error('timeout'))
                .mockRejectedValueOnce('boom');
            await expect(ops.cycleSwitchPort(MAC, 5, 1)).rejects.toThrow('still administratively DISABLED');
            expect(mockRequest.put).toHaveBeenCalledTimes(3);
        });

        it('rejects out-of-range waits', async () => {
            await expect(ops.cycleSwitchPort(MAC, 5, 61)).rejects.toThrow('downSeconds');
            await expect(ops.cycleSwitchPort(MAC, 5, -1)).rejects.toThrow('downSeconds');
        });
    });

    describe('updateSwitchPort', () => {
        it('PATCHes with profileOverrideEnable defaulted and operation lower-cased', async () => {
            (mockRequest.patch as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: null });
            await ops.updateSwitchPort(MAC, 2, { operation: 'SWITCHING' as 'switching', name: 'x' });
            expect(mockRequest.patch).toHaveBeenCalledWith(
                `${BASE}/ports/2`,
                { profileOverrideEnable: true, operation: 'switching', name: 'x' },
                undefined
            );
        });

        it('keeps an explicit profileOverrideEnable', async () => {
            (mockRequest.patch as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: null });
            await ops.updateSwitchPort(MAC, 2, { profileOverrideEnable: false, name: 'x' });
            expect(mockRequest.patch).toHaveBeenCalledWith(`${BASE}/ports/2`, { profileOverrideEnable: false, name: 'x' }, undefined);
        });

        it('rejects empty settings', async () => {
            await expect(ops.updateSwitchPort(MAC, 2, {})).rejects.toThrow('settings');
        });
    });

    describe('createSwitchLag', () => {
        const free = [
            { port: 1, name: 'p1', profileId: 'prof-a', lagPort: false },
            { port: 2, name: 'p2', profileId: 'prof-a', lagPort: false },
            { port: 3, name: 'p3', profileId: 'prof-b', lagPort: true },
        ];

        it('patches the first port and verifies membership', async () => {
            (mockRequest.get as ReturnType<typeof vi.fn>)
                .mockResolvedValueOnce(detail(free))
                .mockResolvedValueOnce(detail(free.map((p) => ({ ...p, lagPort: true }))));
            (mockRequest.patch as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: 'done' });
            const result = await ops.createSwitchLag(MAC, 4, [1, 2]);
            expect(mockRequest.patch).toHaveBeenCalledWith(
                `${BASE}/ports/1`,
                {
                    name: 'p1',
                    profileId: 'prof-a',
                    profileOverrideEnable: true,
                    operation: 'aggregating',
                    lagSetting: { lagId: 4, ports: [1, 2], lagType: LAG_TYPES['lacp-active'] },
                },
                undefined
            );
            expect(result).toEqual({ lagId: 4, ports: [1, 2], lagType: 3, profileId: 'prof-a', applied: true, response: 'done' });
        });

        it('throws when the controller silently ignored the change', async () => {
            (mockRequest.get as ReturnType<typeof vi.fn>).mockResolvedValue(detail(free));
            (mockRequest.patch as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: null });
            await expect(ops.createSwitchLag(MAC, 4, [1, 2], 1, 'prof-z', 'trunk')).rejects.toThrow('do not show as LAG members');
            expect((mockRequest.patch as ReturnType<typeof vi.fn>).mock.calls[0][1]).toMatchObject({
                profileId: 'prof-z',
                name: 'trunk',
                lagSetting: { lagType: 1 },
            });
        });

        it('refuses ports already in a LAG', async () => {
            (mockRequest.get as ReturnType<typeof vi.fn>).mockResolvedValue(detail(free));
            await expect(ops.createSwitchLag(MAC, 4, [2, 3])).rejects.toThrow('already belong to a LAG');
            expect(mockRequest.patch).not.toHaveBeenCalled();
        });

        it('requires a profileId when the first port has none', async () => {
            (mockRequest.get as ReturnType<typeof vi.fn>).mockResolvedValue(detail([{ port: 7 }, { port: 8 }]));
            await expect(ops.createSwitchLag(MAC, 4, [7, 8])).rejects.toThrow('profileId');
        });

        it('falls back to a generated name when the port has none', async () => {
            (mockRequest.get as ReturnType<typeof vi.fn>)
                .mockResolvedValueOnce(detail([{ port: 7, profileId: 'p' }, { port: 8 }]))
                .mockResolvedValueOnce(
                    detail([
                        { port: 7, lagPort: true },
                        { port: 8, lagPort: true },
                    ])
                );
            (mockRequest.patch as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: null });
            await ops.createSwitchLag(MAC, 4, [7, 8]);
            expect((mockRequest.patch as ReturnType<typeof vi.fn>).mock.calls[0][1]).toMatchObject({ name: 'Port7' });
        });

        it('validates arguments before any request', async () => {
            await expect(ops.createSwitchLag(MAC, 0, [1, 2])).rejects.toThrow('lagId');
            await expect(ops.createSwitchLag(MAC, 1, [1])).rejects.toThrow('two distinct');
            await expect(ops.createSwitchLag(MAC, 1, [1, 1])).rejects.toThrow('two distinct');
            await expect(ops.createSwitchLag(MAC, 1, [0, 2])).rejects.toThrow('port');
            await expect(ops.createSwitchLag(MAC, 1, [1, 2], 9)).rejects.toThrow('lagType');
            expect(mockRequest.get).not.toHaveBeenCalled();
        });
    });

    describe('updateSwitchLag', () => {
        it('PATCHes the LAG with profileOverrideEnable defaulted', async () => {
            (mockRequest.patch as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: null });
            await ops.updateSwitchLag(MAC, 2, { name: 'trunk' }, 'site-x');
            expect(mockRequest.patch).toHaveBeenCalledWith(
                `/api/sites/site-x/switches/${MAC}/lags/2`,
                { profileOverrideEnable: true, name: 'trunk' },
                undefined
            );
        });

        it('rejects empty settings and bad ids', async () => {
            await expect(ops.updateSwitchLag(MAC, 2, {})).rejects.toThrow('settings');
            await expect(ops.updateSwitchLag(MAC, 0, { name: 'x' })).rejects.toThrow('lagId');
        });
    });

    describe('deleteSwitchLag', () => {
        it('DELETEs the LAG and reports freed ports', async () => {
            (mockRequest.get as ReturnType<typeof vi.fn>)
                .mockResolvedValueOnce(
                    detail([
                        { port: 1, lagPort: true },
                        { port: 2, lagPort: true },
                        { port: 17, lagPort: true },
                    ])
                )
                .mockResolvedValueOnce(detail([{ port: 1 }, { port: 2 }, { port: 17, lagPort: true }]));
            (mockRequest.delete as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: 'ok' });
            const result = await ops.deleteSwitchLag(MAC, 2);
            expect(mockRequest.delete).toHaveBeenCalledWith(`${BASE}/lags/2`, undefined);
            expect(result).toEqual({ lagId: 2, freedPorts: [1, 2], remainingLagMemberPorts: [17], response: 'ok' });
        });

        it('refuses when the switch has no LAG ports', async () => {
            (mockRequest.get as ReturnType<typeof vi.fn>).mockResolvedValue(detail([{ port: 1 }]));
            await expect(ops.deleteSwitchLag(MAC, 2)).rejects.toThrow('no LAG member ports');
            expect(mockRequest.delete).not.toHaveBeenCalled();
        });

        it('throws when nothing was freed (wrong lagId)', async () => {
            (mockRequest.get as ReturnType<typeof vi.fn>).mockResolvedValue(detail([{ port: 1, lagPort: true }]));
            (mockRequest.delete as ReturnType<typeof vi.fn>).mockResolvedValue({ errorCode: 0, result: null });
            await expect(ops.deleteSwitchLag(MAC, 9)).rejects.toThrow('no port left a LAG');
        });

        it('rejects bad ids', async () => {
            await expect(ops.deleteSwitchLag(MAC, -1)).rejects.toThrow('lagId');
            expect(mockRequest.delete).not.toHaveBeenCalled();
        });
    });
});
