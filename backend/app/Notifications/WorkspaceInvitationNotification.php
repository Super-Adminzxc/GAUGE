<?php

namespace App\Notifications;

use App\Models\WorkspaceInvitation;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

class WorkspaceInvitationNotification extends Notification
{
    use Queueable;

    public function __construct(
        private readonly WorkspaceInvitation $invitation,
        private readonly string $plainToken,
    ) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $workspace = $this->invitation->workspace;
        $role = $this->invitation->role;

        $url = rtrim((string) config('app.frontend_url'), '/').'/invitations/'.urlencode($this->plainToken);

        return (new MailMessage)
            ->subject('You have been invited to '.$workspace->name.' on GAUGE')
            ->greeting('GAUGE workspace invitation')
            ->line(sprintf('%s invited you to join %s as %s.', $this->invitation->inviter?->name ?? 'An administrator', $workspace->name, $role->name))
            ->action('Accept invitation', $url)
            ->line('This invitation expires on '.$this->invitation->expires_at?->toDayDateTimeString().'.')
            ->line('If you were not expecting this invitation, you can ignore this email.');
    }
}
