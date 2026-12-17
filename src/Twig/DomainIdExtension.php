<?php

declare(strict_types=1);

namespace GetCookies\Consent\Twig;

use Twig\Extension\AbstractExtension;
use Twig\TwigFunction;

class DomainIdExtension extends AbstractExtension
{
    /**
     * Extract a 36-character UUID from a raw Domain ID, URL, or loader script snippet.
     */
    public static function extractUuid(?string $raw): string
    {
        $trimmed = trim((string) $raw);
        if ($trimmed === '') {
            return '';
        }
        if (preg_match('/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i', $trimmed, $matches)) {
            return strtolower($matches[0]);
        }

        return $trimmed;
    }

    /**
     * Render the synchronous local standalone banner script tag when no Domain ID is set.
     */
    public static function standaloneScriptTag(string $src, bool $preview = false): string
    {
        $previewAttr = $preview ? ' data-preview="true"' : '';
        return '<script src="'
            . htmlspecialchars($src, ENT_QUOTES, 'UTF-8')
            . '" data-platform="shopware" data-show-branding="true" data-cfasync="false" data-no-optimize="1" data-no-defer="1"'
            . $previewAttr
            . '></script>';
    }

    public function getFunctions(): array
    {
        return [
            new TwigFunction('getcookies_extract_uuid', [self::class, 'extractUuid']),
            new TwigFunction('getcookies_standalone_script', [self::class, 'standaloneScriptTag']),
        ];
    }
}
