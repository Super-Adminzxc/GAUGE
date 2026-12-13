<?php

return [

    /*
    |--------------------------------------------------------------------------
    | System roles
    |--------------------------------------------------------------------------
    |
    | Levels are used only for coarse checks and UI grouping. Permissions are
    | the source of truth for authorization.
    |
    */

    'roles' => [
        'admin' => [
            'name' => 'Admin',
            'description' => 'Full control of the workspace, members, settings, and integrations.',
            'level' => 100,
        ],
        'assessor' => [
            'name' => 'Assessor',
            'description' => 'Runs assessments and scans, verifies findings, remediates, and reports.',
            'level' => 50,
        ],
        'viewer' => [
            'name' => 'Viewer',
            'description' => 'Read-only access to assessments, findings, scans, and reports.',
            'level' => 10,
        ],
    ],

    /*
    |--------------------------------------------------------------------------
    | Permission catalog
    |--------------------------------------------------------------------------
    */

    'permissions' => [
        'workspace.view' => ['name' => 'View workspace', 'group' => 'Workspace'],
        'workspace.update' => ['name' => 'Update workspace', 'group' => 'Workspace'],
        'workspace.delete' => ['name' => 'Delete workspace', 'group' => 'Workspace'],

        'members.view' => ['name' => 'View members', 'group' => 'Members'],
        'members.invite' => ['name' => 'Invite members', 'group' => 'Members'],
        'members.update_role' => ['name' => 'Update member role', 'group' => 'Members'],
        'members.remove' => ['name' => 'Remove members', 'group' => 'Members'],

        'roles.view' => ['name' => 'View roles', 'group' => 'Roles'],
        'roles.manage' => ['name' => 'Manage roles', 'group' => 'Roles'],

        'settings.view' => ['name' => 'View workspace settings', 'group' => 'Settings'],
        'settings.update' => ['name' => 'Update workspace settings', 'group' => 'Settings'],

        'integrations.view' => ['name' => 'View integrations', 'group' => 'Integrations'],
        'integrations.manage' => ['name' => 'Manage integrations', 'group' => 'Integrations'],

        'audit.view' => ['name' => 'View activity log', 'group' => 'Audit'],

        'data.export' => ['name' => 'Export workspace data', 'group' => 'Data'],
        'data.import' => ['name' => 'Import workspace data', 'group' => 'Data'],
        'data.purge' => ['name' => 'Purge workspace data', 'group' => 'Data'],

        'assessments.view' => ['name' => 'View assessments', 'group' => 'Assessments'],
        'assessments.create' => ['name' => 'Create assessments', 'group' => 'Assessments'],
        'assessments.update' => ['name' => 'Update assessments', 'group' => 'Assessments'],
        'assessments.delete' => ['name' => 'Delete assessments', 'group' => 'Assessments'],

        'targets.view' => ['name' => 'View targets', 'group' => 'Targets'],
        'targets.create' => ['name' => 'Create targets', 'group' => 'Targets'],
        'targets.update' => ['name' => 'Update targets', 'group' => 'Targets'],
        'targets.delete' => ['name' => 'Delete targets', 'group' => 'Targets'],

        'scans.view' => ['name' => 'View scans', 'group' => 'Scans'],
        'scans.run' => ['name' => 'Run scans', 'group' => 'Scans'],
        'scans.delete' => ['name' => 'Delete scans', 'group' => 'Scans'],

        'recon.view' => ['name' => 'View reconnaissance', 'group' => 'Recon'],
        'recon.import' => ['name' => 'Import reconnaissance', 'group' => 'Recon'],
        'recon.delete' => ['name' => 'Delete reconnaissance', 'group' => 'Recon'],

        'findings.view' => ['name' => 'View findings', 'group' => 'Findings'],
        'findings.create' => ['name' => 'Create findings', 'group' => 'Findings'],
        'findings.update' => ['name' => 'Update findings', 'group' => 'Findings'],
        'findings.delete' => ['name' => 'Delete findings', 'group' => 'Findings'],
        'findings.verify' => ['name' => 'Verify findings', 'group' => 'Findings'],
        'findings.remediate' => ['name' => 'Manage remediation', 'group' => 'Findings'],
        'findings.mark_fixed' => ['name' => 'Mark findings fixed', 'group' => 'Findings'],
        'ai.run' => ['name' => 'Run AI analysis', 'group' => 'AI'],

        'checklists.view' => ['name' => 'View checklists', 'group' => 'Checklists'],
        'checklists.manage' => ['name' => 'Manage checklists', 'group' => 'Checklists'],

        'reports.view' => ['name' => 'View reports', 'group' => 'Reports'],
        'reports.generate' => ['name' => 'Generate reports', 'group' => 'Reports'],
        'reports.export' => ['name' => 'Export reports', 'group' => 'Reports'],
    ],

    /*
    |--------------------------------------------------------------------------
    | Role → permission matrix
    |--------------------------------------------------------------------------
    |
    | `*` grants every permission in the catalog. Viewer intentionally holds
    | only read permissions, and Assessor intentionally cannot manage members,
    | roles, workspace settings, integrations, or import/purge data.
    |
    */

    'matrix' => [
        'admin' => ['*'],

        'assessor' => [
            'workspace.view',
            'members.view',
            'roles.view',
            'settings.view',
            'integrations.view',
            'audit.view',
            'data.export',
            'assessments.view',
            'assessments.create',
            'assessments.update',
            'assessments.delete',
            'targets.view',
            'targets.create',
            'targets.update',
            'targets.delete',
            'scans.view',
            'scans.run',
            'scans.delete',
            'recon.view',
            'recon.import',
            'recon.delete',
            'findings.view',
            'findings.create',
            'findings.update',
            'findings.delete',
            'findings.verify',
            'findings.remediate',
            'findings.mark_fixed',
            'ai.run',
            'checklists.view',
            'checklists.manage',
            'reports.view',
            'reports.generate',
            'reports.export',
        ],

        'viewer' => [
            'workspace.view',
            'members.view',
            'roles.view',
            'audit.view',
            'assessments.view',
            'targets.view',
            'scans.view',
            'recon.view',
            'findings.view',
            'checklists.view',
            'reports.view',
            'reports.export',
        ],
    ],

];
