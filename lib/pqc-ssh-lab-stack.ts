// account: 069063702441
// EC2 key pair id (console): key-09acf540e4a70612a — use key *name* in -c keyName=...
// ami-05cba0ab960632c6d
import * as cdk from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import { Construct } from "constructs";
import { isIP } from "node:net";

export class PqcSshLabStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const sshCidr = this.node.tryGetContext("sshCidr");
    const keyName = this.node.tryGetContext("keyName");

    if (
      typeof sshCidr !== "string" ||
      !sshCidr.endsWith("/32") ||
      isIP(sshCidr.slice(0, -3)) !== 4
    ) {
      throw new Error("Provide sshCidr as an IPv4 /32");
    }

    if (!keyName) {
      throw new Error("Provide an existing EC2 keyName");
    }

    // Dedicated VPC — no NAT Gateway
    const vpc = new ec2.Vpc(this, "Vpc", {
      maxAzs: 1,
      natGateways: 0,
      ipAddresses: ec2.IpAddresses.cidr("10.100.0.0/16"),
      subnetConfiguration: [
        {
          name: "Public",
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
        },
      ],
    });

    // Allow SSH only from your public IPv4
    const securityGroup = new ec2.SecurityGroup(this, "SecurityGroup", {
      vpc,
      description: "Post-Quantum SSH Lab",
      allowAllOutbound: true,
    });

    securityGroup.addIngressRule(
      ec2.Peer.ipv4(sshCidr),
      ec2.Port.tcp(22),
      "SSH from trusted IP",
    );

    // Import an existing EC2 Key Pair
    const keyPair = ec2.KeyPair.fromKeyPairName(this, "KeyPair", keyName);

    // Official Canonical Ubuntu 26.04 ARM64 AMI
    const machineImage = ec2.MachineImage.fromSsmParameter(
      "/aws/service/canonical/ubuntu/server/26.04/stable/current/arm64/hvm/ebs-gp3/ami-id",
      {
        os: ec2.OperatingSystemType.LINUX,
      },
    );

    const instance = new ec2.Instance(this, "Instance", {
      vpc,
      vpcSubnets: {
        subnetType: ec2.SubnetType.PUBLIC,
      },

      instanceName: "pqc-ssh-lab",
      instanceType: new ec2.InstanceType("t4g.micro"),
      machineImage,
      keyPair,
      securityGroup,

      associatePublicIpAddress: true,
      requireImdsv2: true,

      blockDevices: [
        {
          deviceName: "/dev/sda1",
          volume: ec2.BlockDeviceVolume.ebs(16, {
            volumeType: ec2.EbsDeviceVolumeType.GP3,
            encrypted: true,
            deleteOnTermination: true,
          }),
        },
      ],
    });

    cdk.Tags.of(this).add("Project", "PQC-SSH-Lab");
    cdk.Tags.of(this).add("Environment", "lab");

    new cdk.CfnOutput(this, "InstanceId", {
      value: instance.instanceId,
    });

    new cdk.CfnOutput(this, "PublicIp", {
      value: instance.instancePublicIp,
    });

    new cdk.CfnOutput(this, "SshCommand", {
      value: `ssh -i ~/.ssh/pqc-lab ` + `ubuntu@${instance.instancePublicIp}`,
    });

    new cdk.CfnOutput(this, "PqcSshCommand", {
      value:
        `ssh -v -S none -i ~/.ssh/pqc-lab ` +
        `-o KexAlgorithms=mlkem768x25519-sha256 ` +
        `ubuntu@${instance.instancePublicIp}`,
    });
  }
}
