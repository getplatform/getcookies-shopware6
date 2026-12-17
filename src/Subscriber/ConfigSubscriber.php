<?php

declare(strict_types=1);

namespace GetCookies\Consent\Subscriber;

use GetCookies\Consent\Twig\DomainIdExtension;
use Shopware\Core\System\SystemConfig\Event\SystemConfigChangedEvent;
use Shopware\Core\System\SystemConfig\SystemConfigService;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;

class ConfigSubscriber implements EventSubscriberInterface
{
    private const CONFIG_KEY = 'GetCookiesConsent.config.domainId';

    public function __construct(private readonly SystemConfigService $systemConfigService)
    {
    }

    public static function getSubscribedEvents(): array
    {
        return [
            SystemConfigChangedEvent::class => 'onSystemConfigChanged',
        ];
    }

    public function onSystemConfigChanged(SystemConfigChangedEvent $event): void
    {
        if ($event->getKey() !== self::CONFIG_KEY) {
            return;
        }

        $value = $event->getValue();
        if (!is_string($value)) {
            return;
        }

        $normalized = DomainIdExtension::extractUuid($value);
        if ($normalized !== $value) {
            $this->systemConfigService->set(self::CONFIG_KEY, $normalized, $event->getSalesChannelId());
        }
    }
}
