// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract TrapShieldAttestation {
    event AttestationRecorded(address indexed signer, bytes32 indexed attestationHash, bytes data);

    function recordAttestation(bytes32 attestationHash) external payable {
        _record(attestationHash, msg.data);
    }

    fallback() external payable {
        require(msg.data.length == 32, "TrapShield: expected 32-byte hash");
        bytes32 attestationHash;
        assembly {
            attestationHash := calldataload(0)
        }
        _record(attestationHash, msg.data);
    }

    receive() external payable {
        revert("TrapShield: attestation hash required");
    }

    function _record(bytes32 attestationHash, bytes calldata data) private {
        require(attestationHash != bytes32(0), "TrapShield: empty hash");
        emit AttestationRecorded(msg.sender, attestationHash, data);
    }
}
