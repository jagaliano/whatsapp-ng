import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { releaseTag, versionParts } from '../../scripts/release.mjs';

interface PackageManifest {
    name: string;
    version: string;
    private: boolean;
    author: string;
    license: string;
    main: string;
    repository: { url: string };
    bugs: { url: string };
    homepage: string;
    publishConfig: { tag: string; access: string };
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
    peerDependencies: Record<string, string>;
    files: string[];
    pi: { extensions: string[]; image: string };
}

const manifest = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as PackageManifest;

describe('maintained candidate packaging', () => {
    it('identifies the fork without replacing the original author', () => {
        expect(manifest.name).toBe('whatsapp-ng');
        expect(() => versionParts(manifest.version)).not.toThrow();
        const lock = JSON.parse(readFileSync(new URL('../../package-lock.json', import.meta.url), 'utf8'));
        expect(lock.version).toBe(manifest.version);
        expect(lock.packages[''].version).toBe(manifest.version);
        expect(lock.name).toBe(manifest.name);
        expect(lock.packages[''].name).toBe(manifest.name);
        expect(manifest.author).toBe('Rapha');
        expect(manifest.repository.url).toBe('git+https://github.com/jagaliano/whatsapp-ng.git');
        expect(manifest.bugs.url).toBe('https://github.com/jagaliano/whatsapp-ng/issues');
        expect(manifest.homepage).toBe('https://github.com/jagaliano/whatsapp-ng#readme');
    });

    it('includes the accepted MIT terms and both contributor notices', () => {
        const license = readFileSync(new URL('../../LICENSE', import.meta.url), 'utf8');

        expect(manifest.license).toBe('MIT');
        expect(license).toContain('Copyright (c) 2026 José Antonio Galiano Sandoval');
        expect(license).toContain('Copyright (c) Rapha Castelloes\n');
        expect(license).toContain('Permission is hereby granted, free of charge');
        expect(license).toContain('THE SOFTWARE IS PROVIDED "AS IS"');
    });

    it('uses host-provided wildcard peers, not bundled runtime copies', () => {
        for (const name of ['@mariozechner/pi-coding-agent', '@mariozechner/pi-tui', '@sinclair/typebox']) {
            expect(manifest.peerDependencies[name]).toBe('*');
            expect(manifest.dependencies[name]).toBeUndefined();
            expect(manifest.devDependencies[name]).toBeDefined();
        }
    });

    it('keeps prereleases on next and explicit stable versions on latest', () => {
        expect(manifest.private).toBe(false);
        expect(manifest.publishConfig).toEqual({ tag: releaseTag(manifest.version), access: 'public' });
    });

    it('preserves entry identity and pins the reviewed runtime dependencies', () => {
        expect(manifest.main).toBe('whatsapp-ng.ts');
        expect(manifest.pi.extensions).toEqual(['./whatsapp-ng.ts']);
        expect(manifest.dependencies.baileys).toBe('7.0.0-rc14');
        expect(manifest.dependencies['@llamaindex/liteparse']).toBe('2.17.0');
    });

    it('keeps the README lockup and ships both banner artwork formats', () => {
        const image = 'https://raw.githubusercontent.com/jagaliano/whatsapp-ng/main/assets/whatsapp-ng-lockup.png';
        const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8');
        expect(readme).toContain(`<img src="${image}" alt="whatsapp-ng" width="600">`);
        for (const name of ['assets/whatsapp-ng-lockup.svg', 'assets/whatsapp-ng-lockup.png']) {
            expect(manifest.files).toContain(name);
            expect(existsSync(new URL(`../../${name}`, import.meta.url))).toBe(true);
        }
        expect(readFileSync(new URL('../../assets/whatsapp-ng-lockup.svg', import.meta.url), 'utf8')).toContain('viewBox="0 0 980 300"');
        const png = readFileSync(new URL('../../assets/whatsapp-ng-lockup.png', import.meta.url));
        expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1960, 600]);
    });

    it('uses the supplied square logo in the gallery and ships both logo formats', () => {
        expect(manifest.pi.image).toBe('https://raw.githubusercontent.com/jagaliano/whatsapp-ng/main/assets/whatsapp-ng-logo.png');
        for (const name of ['assets/whatsapp-ng-logo.svg', 'assets/whatsapp-ng-logo.png']) {
            expect(manifest.files).toContain(name);
            expect(existsSync(new URL(`../../${name}`, import.meta.url))).toBe(true);
        }
        expect(readFileSync(new URL('../../assets/whatsapp-ng-logo.svg', import.meta.url), 'utf8')).toContain('viewBox="0 0 512 512"');
        const png = readFileSync(new URL('../../assets/whatsapp-ng-logo.png', import.meta.url));
        expect(png.subarray(0, 8)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1024, 1024]);
    });

    it('does not bundle FFmpeg or maintain Whisper build scripts', () => {
        expect(manifest.dependencies['ffmpeg-static']).toBeUndefined();
        expect(manifest.devDependencies['ffmpeg-static']).toBeUndefined();
        for (const name of ['build-whisper-cli.sh', 'build-whisper-cli.ps1']) {
            expect(existsSync(new URL(`../../scripts/${name}`, import.meta.url))).toBe(false);
        }
    });

    it('pins development aliases to the tested host and patched test tooling', () => {
        expect(manifest.devDependencies['@earendil-works/pi-ai']).toBe('1.12.0');
        expect(manifest.devDependencies['@mariozechner/pi-coding-agent']).toBe('npm:@earendil-works/pi-coding-agent@1.12.0');
        expect(manifest.devDependencies['@mariozechner/pi-tui']).toBe('npm:@earendil-works/pi-tui@1.12.0');
        expect(manifest.devDependencies['@sinclair/typebox']).toBe('npm:typebox@1.3.27');
        expect(manifest.devDependencies.vitest).toBe('5.0.5');
        expect(manifest.devDependencies['@vitest/coverage-v8']).toBe('5.0.5');
        expect(readFileSync(new URL('../../.gitignore', import.meta.url), 'utf8')).not.toMatch(/^package-lock\.json$/m);
    });
});
