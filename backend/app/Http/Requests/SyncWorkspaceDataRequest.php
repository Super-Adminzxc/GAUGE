<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class SyncWorkspaceDataRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, array<int, string>|string>
     */
    public function rules(): array
    {
        return [
            'assessments' => ['present', 'array'],
            'assessments.*.id' => ['required', 'string', 'max:64'],
            'assessments.*.name' => ['required', 'string', 'max:255'],
            'assessments.*.targetId' => ['nullable', 'string', 'max:64'],
            'assessments.*.status' => ['required', 'in:Draft,Queued,Running,Completed,Failed'],
            'assessments.*.created' => ['required', 'date'],
            'assessments.*.updated' => ['required', 'date'],
            'assessments.*.assessor' => ['required', 'string', 'max:255'],
            'assessments.*.dates' => ['nullable', 'string', 'max:255'],

            'targets' => ['present', 'array'],
            'targets.*.id' => ['required', 'string', 'max:64'],
            'targets.*.assessmentId' => ['required', 'string', 'max:64'],
            'targets.*.name' => ['required', 'string', 'max:255'],
            'targets.*.url' => ['required', 'string', 'max:2048'],
            'targets.*.domain' => ['required', 'string', 'max:255'],
            'targets.*.authorizedIps' => ['present', 'array'],
            'targets.*.authorizedIps.*' => ['string', 'max:2048'],
            'targets.*.ports' => ['nullable', 'string', 'max:2048'],
            'targets.*.includedEndpoints' => ['present', 'array'],
            'targets.*.includedEndpoints.*' => ['string', 'max:2048'],
            'targets.*.exclusions' => ['present', 'array'],
            'targets.*.exclusions.*' => ['string', 'max:2048'],
            'targets.*.authorizationReference' => ['present', 'string', 'max:255'],
            'targets.*.validFrom' => ['nullable', 'date'],
            'targets.*.validUntil' => ['nullable', 'date'],

            'scans' => ['present', 'array'],
            'scans.*.id' => ['required', 'string', 'max:64'],
            'scans.*.assessmentId' => ['required', 'string', 'max:64'],
            'scans.*.targetName' => ['nullable', 'string', 'max:255'],
            'scans.*.tool' => ['required', 'in:OWASP ZAP,Nmap,Nuclei,SSLyze'],
            'scans.*.status' => ['required', 'in:pending,running,completed,failed'],
            'scans.*.sourceFile' => ['nullable', 'string', 'max:255'],
            'scans.*.importedAt' => ['required', 'string', 'max:32'],
            'scans.*.alertCount' => ['required', 'integer', 'min:0'],
            'scans.*.findingCount' => ['required', 'integer', 'min:0'],
            'scans.*.hostCount' => ['required', 'integer', 'min:0'],
            'scans.*.openPortCount' => ['required', 'integer', 'min:0'],
            'scans.*.issueCount' => ['nullable', 'integer', 'min:0'],
            'scans.*.rawOutput' => ['nullable', 'string'],

            'recon' => ['present', 'array'],
            'recon.*.id' => ['required', 'string', 'max:64'],
            'recon.*.assessmentId' => ['required', 'string', 'max:64'],
            'recon.*.kind' => ['required', 'in:host,dns,port'],
            'recon.*.host' => ['nullable', 'string', 'max:2048'],
            'recon.*.port' => ['nullable', 'string', 'max:32'],
            'recon.*.protocol' => ['nullable', 'string', 'max:32'],
            'recon.*.state' => ['nullable', 'string', 'max:32'],
            'recon.*.service' => ['nullable', 'string', 'max:255'],
            'recon.*.product' => ['nullable', 'string', 'max:255'],
            'recon.*.version' => ['nullable', 'string', 'max:255'],
            'recon.*.value' => ['required', 'string', 'max:2048'],
            'recon.*.source' => ['required', 'string', 'max:255'],
            'recon.*.collectedAt' => ['required', 'string', 'max:32'],

            'findings' => ['present', 'array'],
            'findings.*.id' => ['required', 'string', 'max:64'],
            'findings.*.assessmentId' => ['required', 'string', 'max:64'],
            'findings.*.severity' => ['required', 'in:Critical,High,Medium,Low,Informational'],
            'findings.*.status' => ['required', 'in:Pending,Confirmed,Rejected'],
            'findings.*.title' => ['required', 'string', 'max:255'],
            'findings.*.endpoint' => ['required', 'string', 'max:2048'],
            'findings.*.source' => ['required', 'string', 'max:255'],
            'findings.*.date' => ['required', 'date'],
            'findings.*.evidence' => ['nullable', 'string'],
            'findings.*.description' => ['nullable', 'string'],
            'findings.*.confidence' => ['nullable', 'string', 'max:255'],
            'findings.*.reference' => ['nullable', 'string'],
            'findings.*.ai' => ['nullable', 'string'],
            'findings.*.aiAnalysis' => ['nullable', 'array'],
            'findings.*.aiRemediation' => ['nullable', 'array'],
            'findings.*.aiModel' => ['nullable', 'string', 'max:255'],
            'findings.*.aiGeneratedAt' => ['nullable', 'string', 'max:32'],
            'findings.*.fix' => ['nullable', 'string'],
            'findings.*.impact' => ['nullable', 'string'],
            'findings.*.verdictNote' => ['nullable', 'string'],
            'findings.*.remediation' => ['nullable', 'array'],
            'findings.*.remediation.owner' => ['nullable', 'string', 'max:255'],
            'findings.*.remediation.dueDate' => ['nullable', 'date'],
            'findings.*.remediation.status' => ['nullable', 'in:Open,In progress,Ready for retest,Fixed'],
            'findings.*.remediation.retestNote' => ['nullable', 'string'],
            'findings.*.pluginId' => ['nullable', 'string', 'max:255'],
            'findings.*.cweid' => ['nullable', 'string', 'max:255'],
            'findings.*.method' => ['nullable', 'string', 'max:32'],
            'findings.*.url' => ['nullable', 'string', 'max:2048'],
            'findings.*.param' => ['nullable', 'string', 'max:255'],

            'checklists' => ['present', 'array'],
            'checklists.*.id' => ['required', 'string', 'max:64'],
            'checklists.*.assessmentId' => ['required', 'string', 'max:64'],
            'checklists.*.name' => ['required', 'string', 'max:255'],
            'checklists.*.items' => ['present', 'array'],
            'checklists.*.items.*.id' => ['required', 'string', 'max:64'],
            'checklists.*.items.*.label' => ['required', 'string', 'max:255'],
            'checklists.*.items.*.status' => ['required', 'in:Not tested,Passed,Failed,Not applicable'],
            'checklists.*.items.*.note' => ['nullable', 'string'],

            'snapshots' => ['present', 'array'],
            'snapshots.*.id' => ['required', 'string', 'max:64'],
            'snapshots.*.assessmentId' => ['required', 'string', 'max:64'],
            'snapshots.*.date' => ['required', 'date'],
            'snapshots.*.time' => ['required', 'string', 'max:32'],
            'snapshots.*.score' => ['required', 'integer', 'between:0,100'],
        ];
    }
}
