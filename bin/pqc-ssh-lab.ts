#!/usr/bin/env node

import * as cdk from 'aws-cdk-lib';
import { PqcSshLabStack } from '../lib/pqc-ssh-lab-stack';

const app = new cdk.App();

new PqcSshLabStack(app, 'PqcSshLabStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: 'ap-southeast-1',
  },
});