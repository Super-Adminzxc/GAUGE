<?php

namespace App\Enums;

enum FindingSource: string
{
    case Zap = 'zap';
    case Nmap = 'nmap';
    case Burp = 'burp';
    case Nuclei = 'nuclei';
    case Assessor = 'assessor';
}
