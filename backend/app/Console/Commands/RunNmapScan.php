<?php

namespace App\Console\Commands;

use App\Services\Scanning\NmapScanner;
use Illuminate\Console\Command;

class RunNmapScan extends Command
{
    /**
     * @var string
     */
    protected $signature = 'nmap:scan {id : The ULID of the queued Nmap scan job}';

    /**
     * @var string
     */
    protected $description = 'Run an Nmap scan for a queued scan job';

    public function handle(NmapScanner $scanner): int
    {
        $id = (string) $this->argument('id');

        if (! preg_match('/^[0-9A-HJKMNP-TV-Z]{26}$/', $id)) {
            $this->error('Invalid scan id.');

            return self::FAILURE;
        }

        if ($scanner->run($id)) {
            $this->info('Scan complete.');

            return self::SUCCESS;
        }

        $this->error('Scan failed. Check the scan status log for details.');

        return self::FAILURE;
    }
}
